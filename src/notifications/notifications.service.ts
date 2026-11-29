import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EmailService } from '../email/email.service';

// Lazy-loaded Expo SDK (ESM-only module — cannot use static import in CommonJS)
let _Expo: any = null;
let _expoInstance: any = null;
let _warnedNoAccessToken = false;

const trueDynamicImport = new Function(
  'specifier',
  'return import(specifier)',
) as (specifier: string) => Promise<any>;

async function getExpo() {
  if (!_Expo) {
    let mod: any;
    try {
      mod = require('expo-server-sdk');
    } catch {
      mod = await trueDynamicImport('expo-server-sdk');
    }
    _Expo = mod.Expo;
    _expoInstance = new _Expo({ accessToken: process.env.EXPO_ACCESS_TOKEN });
  }
  return { Expo: _Expo, expo: _expoInstance };
}

function warnIfNoExpoAccessToken(logger: Logger) {
  if (!process.env.EXPO_ACCESS_TOKEN && !_warnedNoAccessToken) {
    _warnedNoAccessToken = true;
    logger.warn(
      'EXPO_ACCESS_TOKEN is not set — push sends use unauthenticated rate limits.',
    );
  }
}

export interface PushDeliveryOutcome {
  status: 'ok' | 'failed';
  error?: string;
  errorCode?: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  // In-memory fallback queue (last 15 minutes)
  private notificationQueue: Map<
    string,
    Array<{ title: string; body: string; createdAt: number }>
  > = new Map();

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService,
  ) {
    setInterval(() => this.cleanupQueue(), 5 * 60 * 1000);
  }

  private cleanupQueue() {
    const fifteenMinutesAgo = Date.now() - 15 * 60 * 1000;
    for (const [userId, notifications] of this.notificationQueue.entries()) {
      const recent = notifications.filter(
        (n) => n.createdAt > fifteenMinutesAgo,
      );
      if (recent.length === 0) this.notificationQueue.delete(userId);
      else this.notificationQueue.set(userId, recent);
    }
  }

  private queueNotification(userId: string, title: string, body: string) {
    const existing = this.notificationQueue.get(userId) || [];
    existing.push({ title, body, createdAt: Date.now() });
    if (existing.length > 50) existing.shift();
    this.notificationQueue.set(userId, existing);
  }

  async getPendingForUser(
    userId: string,
  ): Promise<Array<{ title: string; body: string; createdAt: number }>> {
    const pending = this.notificationQueue.get(userId) || [];
    this.notificationQueue.delete(userId);
    return pending;
  }

  async checkConfiguration() {
    const issues: string[] = [];
    const recommendations: string[] = [];
    let expoLoadError: string | null = null;
    let expoReachable = false;

    if (!process.env.EXPO_ACCESS_TOKEN) {
      issues.push(
        'EXPO_ACCESS_TOKEN is not set — push sends use unauthenticated rate limits',
      );
      recommendations.push('Set EXPO_ACCESS_TOKEN in backend environment');
    }
    try {
      const { Expo, expo } = await getExpo();
      if (!Expo) expoLoadError = 'Expo SDK failed to initialize';
      if (expo) expoReachable = true;
    } catch (e: any) {
      expoLoadError = e?.message || 'Expo SDK failed to load';
      issues.push(`Expo SDK failed to load: ${expoLoadError}`);
    }

    return {
      expoConfigured: !!process.env.EXPO_ACCESS_TOKEN && expoReachable,
      fcmConfigured: false,
      issues,
      recommendations,
      expoLoadError,
    };
  }

  private async sendPushNotification(
    pushToken: string | null | undefined,
    title: string,
    body: string,
  ): Promise<PushDeliveryOutcome> {
    if (!pushToken) {
      return {
        status: 'failed',
        error: 'No push token',
        errorCode: 'NoPushToken',
      };
    }
    try {
      warnIfNoExpoAccessToken(this.logger);
      const { Expo, expo } = await getExpo();

      if (!Expo.isExpoPushToken(pushToken)) {
        this.logger.warn(`Invalid Expo push token: ${pushToken}`);
        return {
          status: 'failed',
          error: 'Invalid Expo push token',
          errorCode: 'InvalidToken',
        };
      }

      const chunks = expo.chunkPushNotifications([
        {
          to: pushToken,
          title,
          body,
          sound: 'default' as const,
          badge: 1,
          priority: 'default' as const,
          _displayInForeground: true,
        },
      ]);

      const allTicketIds: string[] = [];
      let failedOutcome: PushDeliveryOutcome | null = null;

      for (const chunk of chunks) {
        try {
          const tickets = await expo.sendPushNotificationsAsync(chunk);
          for (const ticket of tickets) {
            if (ticket.id) allTicketIds.push(ticket.id);
            if (ticket.status === 'error') {
              this.logger.error(`Push ticket error: ${ticket.message}`);
              failedOutcome = {
                status: 'failed',
                error: ticket.message,
                errorCode: ticket.details?.error,
              };
              if (ticket.details?.error === 'DeviceNotRegistered') {
                await this.databaseService.query(
                  'UPDATE "User" SET "pushToken" = NULL WHERE "pushToken" = $1',
                  [pushToken],
                );
              }
            }
          }
        } catch (chunkError: any) {
          this.logger.error('Error sending push chunk:', chunkError);
          failedOutcome = {
            status: 'failed',
            error: chunkError?.message || 'Failed to send push chunk',
            errorCode: 'ChunkError',
          };
        }
      }

      if (allTicketIds.length > 0) {
        setTimeout(
          () => this.checkPushReceipts(allTicketIds, pushToken),
          30000,
        );
      }
      if (failedOutcome) return failedOutcome;

      this.logger.log(
        `Push notification sent (${allTicketIds.length} ticket(s))`,
      );
      return { status: 'ok' };
    } catch (error: any) {
      this.logger.error('Error sending push notification:', error);
      return {
        status: 'failed',
        error: error?.message || 'Unexpected error sending push notification',
        errorCode: 'SendException',
      };
    }
  }

  private async checkPushReceipts(receiptIds: string[], pushToken: string) {
    try {
      const { expo } = await getExpo();
      const receipts = await expo.getPushNotificationReceiptsAsync(receiptIds);
      for (const receipt of receipts) {
        if (receipt.status === 'error') {
          this.logger.error(`Push receipt error: ${receipt.message}`);
          if (receipt.details?.error === 'DeviceNotRegistered') {
            await this.databaseService.query(
              'UPDATE "User" SET "pushToken" = NULL WHERE "pushToken" = $1',
              [pushToken],
            );
          }
        }
      }
    } catch (error) {
      this.logger.error('Error checking push receipts:', error);
    }
  }

  async sendPushNotificationByToken(
    pushToken: string,
    title: string,
    body: string,
  ): Promise<PushDeliveryOutcome> {
    return this.sendPushNotification(pushToken, title, body);
  }

  async sendPushNotificationToUser(
    userId: string,
    title: string,
    body: string,
  ): Promise<PushDeliveryOutcome> {
    try {
      const rows = await this.databaseService.query(
        `SELECT "pushToken", name, email FROM "User" WHERE id = $1`,
        [userId],
      );
      const userRow = rows?.[0];
      if (!userRow) {
        return {
          status: 'failed',
          error: 'User not found',
          errorCode: 'UserNotFound',
        };
      }
      if (!userRow.pushToken) {
        return {
          status: 'failed',
          error: 'No push token for user',
          errorCode: 'NoPushToken',
        };
      }
      const result = await this.sendPushNotification(
        userRow.pushToken,
        title,
        body,
      );
      if (result.status === 'failed') {
        this.queueNotification(userId, title, body);
      }
      return result;
    } catch (error: any) {
      this.logger.error(`Failed sending push to user ${userId}:`, error);
      return {
        status: 'failed',
        error: error?.message || 'Failed to send push',
        errorCode: 'SendException',
      };
    }
  }

  async sendEmailToUser(
    userId: string,
    title: string,
    body: string,
  ): Promise<void> {
    const rows = await this.databaseService.query(
      `SELECT email FROM "User" WHERE id = $1`,
      [userId],
    );
    const userRow = rows?.[0];
    if (!userRow?.email) {
      this.logger.warn(`No email found for user ${userId}`);
      return;
    }
    await this.emailService.sendEmail(userRow.email, title, body);
  }

  async logNotification(data: {
    recipientId: string;
    recipientName?: string;
    recipientEmail?: string;
    type: 'push' | 'email';
    title?: string;
    body?: string;
    targetScope?: string;
    targetRole?: string;
    sentById?: string;
    sentByName?: string;
    sentByEmail?: string;
    status?: string;
    errorMessage?: string;
  }) {
    try {
      await this.databaseService.query(
        `INSERT INTO "NotificationLog"
         (id, "recipientId", "recipientName", "recipientEmail", type, title, body,
          "targetScope", "targetRole", "sentById", "sentByName", "sentByEmail",
          status, "errorMessage", "createdAt")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())`,
        [
          data.recipientId || null,
          data.recipientName || null,
          data.recipientEmail || null,
          data.type,
          data.title || null,
          data.body || null,
          data.targetScope || null,
          data.targetRole || null,
          data.sentById || null,
          data.sentByName || null,
          data.sentByEmail || null,
          data.status || null,
          data.errorMessage || null,
        ],
      );
    } catch (error) {
      this.logger.error('Failed to log notification:', error);
    }
  }

  async getNotificationHistory(params: {
    page?: number;
    limit?: number;
    type?: string;
    search?: string;
  }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const offset = (page - 1) * limit;
    const where: string[] = [];
    const values: any[] = [];
    let i = 1;
    if (params.type) {
      where.push(`type = $${i++}`);
      values.push(params.type);
    }
    if (params.search) {
      where.push(
        `(title ILIKE $${i} OR body ILIKE $${i} OR "recipientEmail" ILIKE $${i} OR "recipientName" ILIKE $${i})`,
      );
      values.push(`%${params.search}%`);
      i++;
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    try {
      const items = await this.databaseService.query(
        `SELECT * FROM "NotificationLog" ${whereSql} ORDER BY "createdAt" DESC LIMIT $${i++} OFFSET $${i++}`,
        [...values, limit, offset],
      );
      const countRows = await this.databaseService.query(
        `SELECT COUNT(*)::int AS total FROM "NotificationLog" ${whereSql}`,
        values,
      );
      return { items, total: countRows?.[0]?.total || 0, page, limit };
    } catch (error) {
      this.logger.error('Failed to get notification history:', error);
      return { items: [], total: 0, page, limit };
    }
  }

  async getNotificationStats() {
    try {
      const rows = await this.databaseService.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status = 'success')::int AS success,
          COUNT(*) FILTER (WHERE status = 'error' OR status = 'failed')::int AS failed,
          COUNT(*) FILTER (WHERE type = 'push')::int AS push,
          COUNT(*) FILTER (WHERE type = 'email')::int AS email
        FROM "NotificationLog"
      `);
      return (
        rows?.[0] || { total: 0, success: 0, failed: 0, push: 0, email: 0 }
      );
    } catch (error) {
      this.logger.error('Failed to get notification stats:', error);
      return { total: 0, success: 0, failed: 0, push: 0, email: 0 };
    }
  }

  async getAllUsersWithPushTokens(): Promise<any[]> {
    try {
      return await this.databaseService.query(
        `SELECT id, name, email, "pushToken" FROM "User"
         WHERE "pushToken" IS NOT NULL AND "pushToken" != ''`,
      );
    } catch (error) {
      this.logger.error('Failed to get users with push tokens:', error);
      return [];
    }
  }

  async getUsersWithPushTokensByRole(role: string): Promise<any[]> {
    try {
      return await this.databaseService.query(
        `SELECT id, name, email, "pushToken" FROM "User"
         WHERE "pushToken" IS NOT NULL AND "pushToken" != ''
           AND LOWER(COALESCE(role::text, '')) = LOWER($1)`,
        [role],
      );
    } catch (error) {
      this.logger.error(
        `Failed to get push token users by role ${role}:`,
        error,
      );
      return [];
    }
  }

  async getAllUsers(): Promise<any[]> {
    try {
      return await this.databaseService.query(
        `SELECT id, name, email, "pushToken" FROM "User"`,
      );
    } catch (error) {
      this.logger.error('Failed to get users:', error);
      return [];
    }
  }

  async getUsersByRole(role: string): Promise<any[]> {
    try {
      return await this.databaseService.query(
        `SELECT id, name, email, "pushToken" FROM "User" WHERE LOWER(COALESCE(role::text, '')) = LOWER($1)`,
        [role],
      );
    } catch (error) {
      this.logger.error(`Failed to get users by role ${role}:`, error);
      return [];
    }
  }

  // Cron handlers expected by CronController
  async handleAppointmentReminders(): Promise<void> {
    this.logger.log('handleAppointmentReminders: no-op (not implemented)');
  }

  async handleRecurringAppointments(): Promise<void> {
    this.logger.log('handleRecurringAppointments: no-op (not implemented)');
  }

  async processAppointmentLifecycle(): Promise<void> {
    this.logger.log('processAppointmentLifecycle: no-op (not implemented)');
  }
}

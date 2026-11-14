import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EmailService } from '../email/email.service';

/**
 * Push Notification Service using Expo SDK
 *
 * CONFIGURATION REQUIRED:
 * 1. Set EXPO_ACCESS_TOKEN in .env (get from expo.dev/accounts -> Account -> Tokens)
 * 2. Add FCM Server Key in Expo Dashboard:
 *    - Go to https://expo.dev/accounts/black-box01/projects/beautcia
 *    * Settings -> Credentials -> Android -> FCM Server Key
 *    - Get FCM key from Firebase Console (Project Settings -> Cloud Messaging)
 *
 * Without FCM key, Android push notifications will fail with:
 *   "Unable to retrieve the FCM server key for the recipient's app."
 */

// Lazy-loaded Expo SDK (ESM-only module — cannot use static import in CommonJS)
let _Expo: any = null;
let _expoInstance: any = null;
let _warnedNoAccessToken = false;

// TypeScript compiles `await import()` down to `require()` in CommonJS output,
// which crashes on older Node serverless runtimes (Vercel) with
// "require() of ES Module expo-server-sdk ... not supported". `new Function`
// hides the import() from tsc so a TRUE dynamic ESM import survives compilation
// on any Node >= 12.17, regardless of the deployed runtime version.
const trueDynamicImport = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<any>;

async function getExpo() {
  if (!_Expo) {
    let mod: any;
    try {
      mod = require('expo-server-sdk');
    } catch {
      mod = await trueDynamicImport('expo-server-sdk');
    }
    _Expo = mod.Expo;
    // accessToken is undefined-safe: Expo client works without it (unauthenticated
    // rate limits), but a token raises send quotas and is required for large
    // broadcasts. Set EXPO_ACCESS_TOKEN in .env / Vercel project env.
    _expoInstance = new _Expo({ accessToken: process.env.EXPO_ACCESS_TOKEN });
  }
  return { Expo: _Expo, expo: _expoInstance };
}

function warnIfNoExpoAccessToken(logger: Logger) {
  if (!process.env.EXPO_ACCESS_TOKEN && !_warnedNoAccessToken) {
    _warnedNoAccessToken = true;
    logger.warn(
      'EXPO_ACCESS_TOKEN is not set — push sends use unauthenticated rate limits. ' +
        'Generate one at expo.ai → Account → Tokens (or run: eas config --get EXPO_ACCESS_TOKEN).',
    );
  }
}

/** Result of a single push dispatch attempt through Expo. */
export interface PushDeliveryOutcome {
  status: 'ok' | 'failed';
  error?: string;
  errorCode?: string;
}

/**
 * Push notification status for tracking
 */
export interface PushNotificationRecord {
  id: string;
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
  status: string;
  errorMessage?: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  // Plan B: In-memory queue for fallback polling (last 15 minutes)
  private notificationQueue: Map<
    string,
    Array<{ title: string; body: string; createdAt: number }>
  > = new Map();

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService,
  ) {
    // Clean up old entries every 5 minutes
    setInterval(() => this.cleanupQueue(), 5 * 60 * 1000);
  }

  private cleanupQueue() {
    const fifteenMinutesAgo = Date.now() - 15 * 60 * 1000;
    for (const [userId, notifications] of this.notificationQueue.entries()) {
      const recent = notifications.filter(n => n.createdAt > fifteenMinutesAgo);
      if (recent.length === 0) {
        this.notificationQueue.delete(userId);
      } else {
        this.notificationQueue.set(userId, recent);
      }
    }
  }

  /**
   * Queue a notification for later delivery (fallback when push fails)
   */
  private queueNotification(
    userId: string,
    title: string,
    body: string,
  ) {
    const existing = this.notificationQueue.get(userId) || [];
    existing.push({ title, body, createdAt: Date.now() });
    if (existing.length > 50) {
      existing.shift();
    }
    this.notificationQueue.set(userId, existing);
  }

  /**
   * Get queued notifications for a user (for client-side polling fallback)
   */
  async getPendingForUser(
    userId: string,
  ): Promise<Array<{ title: string; body: string; createdAt: number }>> {
    const pending = this.notificationQueue.get(userId) || [];
    this.notificationQueue.delete(userId);
    return pending;
  }

  /**
   * Check push notification configuration status
   */
  async checkConfiguration() {
    const issues: string[] = [];
    const recommendations: string[] = [];

    // Check EXPO_ACCESS_TOKEN
    if (!process.env.EXPO_ACCESS_TOKEN) {
      issues.push(
        'EXPO_ACCESS_TOKEN is not set — push notifications will use unauthenticated rate limits',
      );
      recommendations.push(
        'Set EXPO_ACCESS_TOKEN in .env — get it from expo.ai → Account → Tokens',
      );
    }

    // Check if EXPO SDK is loadable
    let expoLoadError: string | null = null;
    try {
      const { Expo } = await getExpo();
      if (!Expo) {
        expoLoadError = 'Expo SDK failed to initialize';
      }
    } catch (e: any) {
      expoLoadError = e.message;
    }

    if (expoLoadError) {
      issues.push(`Expo SDK failed to load: ${expoLoadError}`);
      recommendations.push(
        'Ensure expo-server-sdk is installed: npm install expo-server-sdk',
      );
    }

    // Check if we can reach Expo API
    let expoReachable = false;
    try {
      const { expo } = await getExpo();
      // Just verify the client was created
      if (expo) {
        expoReachable = true;
      }
    } catch (e: any) {
      expoLoadError = e.message;
    }

    return {
      expoConfigured: !!process.env.EXPO_ACCESS_TOKEN && expoReachable,
      fcmConfigured: false, // Can't check from backend — must check Expo Dashboard
      issues,
      recommendations,
      expoLoadError,
    };
  }

  /**
   * Send push notification using Expo.
   * Returns the real delivery outcome instead of swallowing ticket errors,
   * so callers (e.g. the admin broadcast endpoint) can report truthfully.
   */
  private async sendPushNotification(
    pushToken: string,
    title: string,
    body: string,
  ): Promise<PushDeliveryOutcome> {
    try {
      warnIfNoExpoAccessToken(this.logger);
      const { Expo, expo } = await getExpo();

      // Validate token before sending
      if (!Expo.isExpoPushToken(pushToken)) {
        this.logger.warn(`Invalid Expo push token: ${pushToken}`);
        return {
          status: 'failed',
          error: 'Invalid Expo push token',
          errorCode: 'InvalidToken',
        };
      }

      // Send via Expo SDK (ticket-level errors are returned synchronously —
      // e.g. Android InvalidCredentials when the EAS project has no FCM key)
      // iOS-specific options: priority 'default' ensures immediate delivery,
      // _displayInForeground shows notification when app is in foreground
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

      // Collect all ticket IDs for receipt checking
      const allTicketIds: string[] = [];
      let failedOutcome: PushDeliveryOutcome | null = null;

      for (const chunk of chunks) {
        try {
          const tickets = await expo.sendPushNotificationsAsync(chunk);

          // Check each ticket for immediate errors and collect IDs
          for (const ticket of tickets) {
            if (ticket.id) {
              allTicketIds.push(ticket.id);
            }
            if (ticket.status === 'error') {
              this.logger.error(`Push ticket error: ${ticket.message}`);
              failedOutcome = {
                status: 'failed',
                error: ticket.message,
                errorCode: ticket.details?.error,
              };
              // Clear stale token when device is no longer registered
              if (ticket.details?.error === 'DeviceNotRegistered') {
                await this.databaseService.query(
                  'UPDATE "User" SET "pushToken" = NULL WHERE "pushToken" = $1',
                  [pushToken],
                );
                this.logger.log('Cleared stale push token for DeviceNotRegistered');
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

      // Schedule receipt check (fire-and-forget) to detect APNs/FCM delivery errors
      // Receipts take ~30s to be available; this reveals if APNs rejected the notification.
      // NOTE: on serverless (Vercel) the function may be frozen before this timer fires —
      // ticket-level errors above are synchronous and already cover credential failures.
      if (allTicketIds.length > 0) {
        setTimeout(() => this.checkPushReceipts(allTicketIds, pushToken), 30000);
      }

      if (failedOutcome) {
        return failedOutcome;
      }

      this.logger.log(`Push notification sent successfully (${allTicketIds.length} ticket(s))`);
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

  /**
   * Check delivery receipts for sent pushes
   */
  private async checkPushReceipts(receiptIds: string[], pushToken: string) {
    try {
      const { expo } = await getExpo();
      const receipts = await expo.getPushNotificationReceiptsAsync(receiptIds);

      for (const receipt of receipts) {
        if (receipt.status === 'error') {
          this.logger.error(
            `Push receipt error: ${receipt.message}`,
            receipt.details,
          );
          // Clear stale token when device is no longer registered
          if (receipt.details?.error === 'DeviceNotRegistered') {
            await this.databaseService.query(
              'UPDATE "User" SET "pushToken" = NULL WHERE "pushToken" = $1',
              [pushToken],
            );
            this.logger.log('Cleared stale push token for DeviceNotRegistered');
          }
        }
      }
    } catch (error) {
      this.logger.error('Error checking push receipts:', error);
    }
  }

  /**
   * Send push notification to a specific user
   */
  async sendPushNotificationToUser(
    userId: string,
    title: string,
    body: string,
  ): Promise<PushDeliveryOutcome> {
    // Get user's push token from database
    const user = await this.databaseService.query(
      `SELECT "pushToken" FROM "User" WHERE id = $1`,
      [userId],
    );

    if (!user.rows?.[0]?.pushToken) {
      this.logger.warn(`No push token for user ${userId}`);
      return {
        status: 'failed',
        error: 'No push token for user',
        errorCode: 'NoPushToken',
      };
    }

    return this.sendPushNotification(user.rows[0].pushToken, title, body);
  }

  /**
   * Send push notification by push token directly
   */
  async sendPushNotificationByToken(
    pushToken: string,
    title: string,
    body: string,
  ): Promise<PushDeliveryOutcome> {
    return this.sendPushNotification(pushToken, title, body);
  }

  /**
   * Log a notification to the database for tracking
   */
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
          params.recipientId || null,
          params.recipientName || null,
          params.recipientEmail || null,
          params.type,
          params.title || null,
          params.body || null,
          params.targetScope || null,
          params.targetRole || null,
          params.sentById || null,
          params.sentByName || null,
          params.sentByEmail || null,
          params.status || null,
          params.errorMessage || null,
        ],
      );
    } catch (error) {
      this.logger.error('Failed to log notification to database:', error);
    }
  }

  /**
   * Send push notification to a user and log it
   */
  async sendNotificationToUser(
    userId: string,
    title: string,
    body: string,
    options?: {
      authorId?: string;
      authorName?: string;
      authorEmail?: string;
      context?: string;
    },
  ): Promise<PushDeliveryOutcome> {
    // Get user details
    const user = await this.databaseService.query(
      `SELECT "pushToken", "name", "email" FROM "User" WHERE id = $1`,
      [userId],
    );

    if (!user.rows?.[0]) {
      this.logger.warn(`User ${userId} not found for notification`);
      return {
        status: 'failed',
        error: 'User not found',
        errorCode: 'UserNotFound',
      };
    }

    const userRow = user.rows[0];

    // Send push notification
    const result = await this.sendPushNotification(
      userRows[0].pushToken || '',
      title,
      body,
    );

    // Log the notification
    try {
      await this.databaseService.query(
        `INSERT INTO "NotificationLog"
         (id, "recipientId", "recipientName", "recipientEmail", type, title, body,
          "targetScope", "targetRole", "sentById", "sentByName", "sentByEmail",
          status, "errorMessage", "createdAt")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())`,
        [
          userId,
          userRow.name || null,
          userRow.email || null,
          'push',
          title,
          body,
          options?.targetScope || null,
          options?.targetRole || null,
          options?.authorId || null,
          options?.authorName || null,
          options?.authorEmail || null,
          result.status || 'failed',
          result.error || null,
        ],
      );
    } catch (error) {
      this.logger.error('Failed to log notification to database:', error);
    }

    return result;
  }
}

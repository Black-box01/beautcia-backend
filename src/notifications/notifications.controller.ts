import { Controller, Post, Get, Body, Query, Req, UseGuards, Logger } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

interface SendPushNotificationDto {
  title: string;
  body: string;
  targetUsers?: string[]; // User IDs for specific users
  targetRole?: 'client' | 'business' | 'admin'; // Target by role
  sendToAll?: boolean; // Send to all users
}

interface SendEmailDto {
  subject: string;
  body: string;
  targetUsers?: string[]; // User IDs for specific users
  targetRole?: 'client' | 'business' | 'admin'; // Target by role
  sendToAll?: boolean; // Send to all users
}

// Development account to exclude from tracking
const DEV_ACCOUNT_EMAIL = 'onyevide@gmail.com';

@Controller('notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
export class NotificationsController {
  private readonly logger = new Logger(NotificationsController.name);

  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('pending')
  @UseGuards(JwtAuthGuard)
  async getPendingNotifications(@Req() req: any) {
    const userId = req.user.userId;
    return this.notificationsService.getPendingForUser(userId);
  }

  @Get('history')
  @Roles('admin', 'super_admin')
  async getNotificationHistory(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('type') type?: string,
    @Query('search') search?: string,
  ) {
    return this.notificationsService.getNotificationHistory({
      page: page ? parseInt(page) : undefined,
      limit: limit ? parseInt(limit) : undefined,
      type,
      search,
    });
  }

  @Get('stats')
  @Roles('admin', 'super_admin')
  async getNotificationStats() {
    return this.notificationsService.getNotificationStats();
  }

  @Post('admin/send-push')
  @Roles('admin', 'super_admin')
  async sendAdminPushNotification(@Body() dto: SendPushNotificationDto, @Req() req: any) {
    this.logger.log(`Admin sending push notification: ${dto.title}`);

    // Get the admin sender info
    const adminUserId = req.user.userId;
    let adminName = 'Admin';
    let adminEmail = '';
    try {
      const adminResult = await (this.notificationsService as any).databaseService.query(
        'SELECT name, email FROM "User" WHERE id = $1',
        [adminUserId],
      );
      if (adminResult.length > 0) {
        adminName = adminResult[0].name || 'Admin';
        adminEmail = adminResult[0].email || '';
      }
    } catch (e) {
      // Non-critical — proceed with defaults
    }

    // Determine target scope label
    let targetScope = 'specific';
    if (dto.sendToAll) targetScope = 'all';
    else if (dto.targetRole) targetScope = 'role';
    
    try {
      let results: Array<{ userId: string; status: 'success' | 'error'; message: string }> = [];
      const deliveryErrorCodes = new Set<string>();

      // Determine which users to send to
      let targetUserIds: string[] = [];
      let userMap: Map<string, { name: string; email: string }> = new Map();

      if (dto.sendToAll) {
        const allUsersResult = await this.notificationsService.getAllUsersWithPushTokens();
        // Exclude dev account
        const filtered = allUsersResult.filter((u: any) => u.email !== DEV_ACCOUNT_EMAIL);
        targetUserIds = filtered.map((u: any) => u.id);
        filtered.forEach((u: any) => userMap.set(u.id, { name: u.name, email: u.email }));
      } else if (dto.targetRole) {
        const roleUsersResult = await this.notificationsService.getUsersWithPushTokensByRole(dto.targetRole);
        const filtered = roleUsersResult.filter((u: any) => u.email !== DEV_ACCOUNT_EMAIL);
        targetUserIds = filtered.map((u: any) => u.id);
        filtered.forEach((u: any) => userMap.set(u.id, { name: u.name, email: u.email }));
      } else if (dto.targetUsers && dto.targetUsers.length > 0) {
        // For specific users, look up their details and exclude dev account
        for (const userId of dto.targetUsers) {
          try {
            const userResult = await (this.notificationsService as any).databaseService.query(
              'SELECT id, name, email FROM "User" WHERE id = $1',
              [userId],
            );
            if (userResult.length > 0 && userResult[0].email !== DEV_ACCOUNT_EMAIL) {
              targetUserIds.push(userId);
              userMap.set(userId, { name: userResult[0].name, email: userResult[0].email });
            }
          } catch (e) {
            // Skip users that can't be looked up
          }
        }
      } else {
        return {
          success: false,
          message: 'No target users specified. Provide targetUsers, targetRole, or set sendToAll to true.',
          results: [],
        };
      }

      // Send notifications to each user and log — status reflects the actual
      // Expo ticket outcome, not merely "the call did not throw"
      for (const userId of targetUserIds) {
        const userInfo = userMap.get(userId) || { name: '', email: '' };
        try {
          const outcome = await this.notificationsService.sendPushNotificationToUser(
            userId,
            dto.title,
            dto.body,
          );

          if (outcome.status === 'ok') {
            results.push({
              userId,
              status: 'success',
              message: 'Notification sent successfully',
            });

            // Log the notification
            await this.notificationsService.logNotification({
              recipientId: userId,
              recipientName: userInfo.name,
              recipientEmail: userInfo.email,
              type: 'push',
              title: dto.title,
              body: dto.body,
              targetScope,
              targetRole: dto.targetRole || undefined,
              sentById: adminUserId,
              sentByName: adminName,
              sentByEmail: adminEmail,
              status: 'success',
            });
          } else {
            // Expo rejected the dispatch (e.g. InvalidCredentials for Android
            // devices when the FCM key is missing, or a stale token)
            deliveryErrorCodes.add(outcome.errorCode || 'Unknown');
            const failMessage = outcome.error || 'Failed to deliver push notification';
            results.push({
              userId,
              status: 'error',
              message: failMessage,
            });

            await this.notificationsService.logNotification({
              recipientId: userId,
              recipientName: userInfo.name,
              recipientEmail: userInfo.email,
              type: 'push',
              title: dto.title,
              body: dto.body,
              targetScope,
              targetRole: dto.targetRole || undefined,
              sentById: adminUserId,
              sentByName: adminName,
              sentByEmail: adminEmail,
              status: 'error',
              errorMessage: failMessage,
            });
          }
        } catch (error) {
          results.push({
            userId,
            status: 'error',
            message: error.message || 'Failed to send notification',
          });

          // Log the failure
          await this.notificationsService.logNotification({
            recipientId: userId,
            recipientName: userInfo.name,
            recipientEmail: userInfo.email,
            type: 'push',
            title: dto.title,
            body: dto.body,
            targetScope,
            targetRole: dto.targetRole || undefined,
            sentById: adminUserId,
            sentByName: adminName,
            sentByEmail: adminEmail,
            status: 'error',
            errorMessage: error.message || 'Failed to send notification',
          });
        }
      }

      const successCount = results.filter(r => r.status === 'success').length;
      const errorCount = results.filter(r => r.status === 'error').length;

      return {
        success: true,
        message:
          errorCount > 0
            ? `Push notification delivered to ${successCount} of ${targetUserIds.length} device(s) — ${errorCount} failed`
            : `Push notification sent to ${successCount} user(s)`,
        totalTargeted: targetUserIds.length,
        successCount,
        errorCount,
        deliveryErrors: Array.from(deliveryErrorCodes),
        results,
      };
    } catch (error) {
      this.logger.error('Failed to send admin push notification:', error);
      return {
        success: false,
        message: error.message || 'Failed to send push notifications',
        results: [],
      };
    }
  }

  @Post('admin/send-email')
  @Roles('admin', 'super_admin')
  async sendAdminEmail(@Body() dto: SendEmailDto, @Req() req: any) {
    this.logger.log(`Admin sending email: ${dto.subject}`);

    // Get the admin sender info
    const adminUserId = req.user.userId;
    let adminName = 'Admin';
    let adminEmail = '';
    try {
      const adminResult = await (this.notificationsService as any).databaseService.query(
        'SELECT name, email FROM "User" WHERE id = $1',
        [adminUserId],
      );
      if (adminResult.length > 0) {
        adminName = adminResult[0].name || 'Admin';
        adminEmail = adminResult[0].email || '';
      }
    } catch (e) {
      // Non-critical — proceed with defaults
    }

    // Determine target scope label
    let targetScope = 'specific';
    if (dto.sendToAll) targetScope = 'all';
    else if (dto.targetRole) targetScope = 'role';

    try {
      let results: Array<{ userId: string; status: 'success' | 'error'; message: string }> = [];

      // Determine which users to send to
      let targetUserIds: string[] = [];
      let userMap: Map<string, { name: string; email: string }> = new Map();

      if (dto.sendToAll) {
        const allUsers = await this.notificationsService.getAllUsers();
        const filtered = allUsers.filter((u: any) => u.email !== DEV_ACCOUNT_EMAIL);
        targetUserIds = filtered.map((u: any) => u.id);
        filtered.forEach((u: any) => userMap.set(u.id, { name: u.name, email: u.email }));
      } else if (dto.targetRole) {
        const roleUsers = await this.notificationsService.getUsersByRole(dto.targetRole);
        const filtered = roleUsers.filter((u: any) => u.email !== DEV_ACCOUNT_EMAIL);
        targetUserIds = filtered.map((u: any) => u.id);
        filtered.forEach((u: any) => userMap.set(u.id, { name: u.name, email: u.email }));
      } else if (dto.targetUsers && dto.targetUsers.length > 0) {
        for (const userId of dto.targetUsers) {
          try {
            const userResult = await (this.notificationsService as any).databaseService.query(
              'SELECT id, name, email FROM "User" WHERE id = $1',
              [userId],
            );
            if (userResult.length > 0 && userResult[0].email !== DEV_ACCOUNT_EMAIL) {
              targetUserIds.push(userId);
              userMap.set(userId, { name: userResult[0].name, email: userResult[0].email });
            }
          } catch (e) {
            // Skip users that can't be looked up
          }
        }
      } else {
        return {
          success: false,
          message: 'No target users specified. Provide targetUsers, targetRole, or set sendToAll to true.',
          results: [],
        };
      }

      // Send emails to each user and log
      for (const userId of targetUserIds) {
        const userInfo = userMap.get(userId) || { name: '', email: '' };
        try {
          await this.notificationsService.sendEmailToUser(
            userId,
            dto.subject,
            dto.body,
          );
          results.push({
            userId,
            status: 'success',
            message: 'Email sent successfully',
          });

          // Log the email
          await this.notificationsService.logNotification({
            recipientId: userId,
            recipientName: userInfo.name,
            recipientEmail: userInfo.email,
            type: 'email',
            title: dto.subject,
            body: dto.body,
            targetScope,
            targetRole: dto.targetRole || undefined,
            sentById: adminUserId,
            sentByName: adminName,
            sentByEmail: adminEmail,
            status: 'success',
          });
        } catch (error) {
          results.push({
            userId,
            status: 'error',
            message: error.message || 'Failed to send email',
          });

          // Log the failure
          await this.notificationsService.logNotification({
            recipientId: userId,
            recipientName: userInfo.name,
            recipientEmail: userInfo.email,
            type: 'email',
            title: dto.subject,
            body: dto.body,
            targetScope,
            targetRole: dto.targetRole || undefined,
            sentById: adminUserId,
            sentByName: adminName,
            sentByEmail: adminEmail,
            status: 'error',
            errorMessage: error.message || 'Failed to send email',
          });
        }
      }

      const successCount = results.filter(r => r.status === 'success').length;
      const errorCount = results.filter(r => r.status === 'error').length;

      return {
        success: true,
        message: `Email sent to ${successCount} user(s)`,
        totalTargeted: targetUserIds.length,
        successCount,
        errorCount,
        results,
      };
    } catch (error) {
      this.logger.error('Failed to send admin email:', error);
      return {
        success: false,
        message: error.message || 'Failed to send emails',
        results: [],
      };
    }
  }
}

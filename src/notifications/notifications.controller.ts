import { Controller, Post, Get, Body, Req, UseGuards, Logger } from '@nestjs/common';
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

  @Post('admin/send-push')
  @Roles('admin', 'super_admin')
  async sendAdminPushNotification(@Body() dto: SendPushNotificationDto) {
    this.logger.log(`Admin sending push notification: ${dto.title}`);
    
    try {
      let results: Array<{ userId: string; status: 'success' | 'error'; message: string }> = [];

      // Determine which users to send to
      let targetUserIds: string[] = [];

      if (dto.sendToAll) {
        // Get all users with push tokens
        const allUsersResult = await this.notificationsService.getAllUsersWithPushTokens();
        targetUserIds = allUsersResult.map(user => user.id);
      } else if (dto.targetRole) {
        // Get users by role
        const roleUsersResult = await this.notificationsService.getUsersWithPushTokensByRole(dto.targetRole);
        targetUserIds = roleUsersResult.map(user => user.id);
      } else if (dto.targetUsers && dto.targetUsers.length > 0) {
        // Use specific user IDs
        targetUserIds = dto.targetUsers;
      } else {
        return {
          success: false,
          message: 'No target users specified. Provide targetUsers, targetRole, or set sendToAll to true.',
          results: [],
        };
      }

      // Send notifications to each user
      for (const userId of targetUserIds) {
        try {
          await this.notificationsService.sendPushNotificationToUser(
            userId,
            dto.title,
            dto.body,
          );
          results.push({
            userId,
            status: 'success',
            message: 'Notification sent successfully',
          });
        } catch (error) {
          results.push({
            userId,
            status: 'error',
            message: error.message || 'Failed to send notification',
          });
        }
      }

      const successCount = results.filter(r => r.status === 'success').length;
      const errorCount = results.filter(r => r.status === 'error').length;

      return {
        success: true,
        message: `Push notification sent to ${successCount} user(s)`,
        totalTargeted: targetUserIds.length,
        successCount,
        errorCount,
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
  async sendAdminEmail(@Body() dto: SendEmailDto) {
    this.logger.log(`Admin sending email: ${dto.subject}`);
    
    try {
      let results: Array<{ userId: string; status: 'success' | 'error'; message: string }> = [];

      // Determine which users to send to
      let targetUserIds: string[] = [];

      if (dto.sendToAll) {
        // Get all users
        const allUsers = await this.notificationsService.getAllUsers();
        targetUserIds = allUsers.map(user => user.id);
      } else if (dto.targetRole) {
        // Get users by role
        const roleUsers = await this.notificationsService.getUsersByRole(dto.targetRole);
        targetUserIds = roleUsers.map(user => user.id);
      } else if (dto.targetUsers && dto.targetUsers.length > 0) {
        // Use specific user IDs
        targetUserIds = dto.targetUsers;
      } else {
        return {
          success: false,
          message: 'No target users specified. Provide targetUsers, targetRole, or set sendToAll to true.',
          results: [],
        };
      }

      // Send emails to each user
      for (const userId of targetUserIds) {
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
        } catch (error) {
          results.push({
            userId,
            status: 'error',
            message: error.message || 'Failed to send email',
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

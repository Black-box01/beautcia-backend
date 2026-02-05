import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Request,
  Query,
} from '@nestjs/common';
import { MessagingService } from './messaging.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('messages')
@UseGuards(JwtAuthGuard)
export class MessagingController {
  constructor(private readonly messagingService: MessagingService) {}

  @Get()
  async getUserMessages(@Request() req, @Query('limit') limit?: string) {
    const limitNumber = limit ? parseInt(limit, 10) : 50;
    return this.messagingService.getUserMessages(req.user.userId, limitNumber);
  }

  @Get('conversation/:userId')
  async getConversation(
    @Param('userId') userId: string,
    @Request() req,
    @Query('limit') limit?: string,
  ) {
    const limitNumber = limit ? parseInt(limit, 10) : 50;
    return this.messagingService.getConversation(
      req.user.userId,
      userId,
      limitNumber,
    );
  }

  @Get('unread-count')
  async getUnreadCount(@Request() req) {
    return this.messagingService.getUnreadCount(req.user.userId);
  }

  @Post('send')
  async sendMessage(
    @Body('recipientId') recipientId: string,
    @Body('content') content: string,
    @Request() req,
  ) {
    const message = await this.messagingService.sendMessage(
      req.user.userId,
      recipientId,
      content,
    );

    return message;
  }

  @Post(':id/read')
  async markAsRead(@Param('id') id: string, @Request() req) {
    const message = await this.messagingService.markAsRead(id, req.user.userId);
    return message;
  }

  @Get('support')
  async getSupportMessages(@Request() req, @Query('limit') limit?: string) {
    const limitNumber = limit ? parseInt(limit, 10) : 50;
    return this.messagingService.getSupportMessages(
      req.user.userId,
      limitNumber,
    );
  }

  // For admins to view a user's support thread
  @Get('support/:userId')
  async getUserSupportMessages(
    @Param('userId') targetUserId: string,
    @Request() req,
    @Query('limit') limit?: string,
  ) {
    // Ideally check if req.user is admin
    const limitNumber = limit ? parseInt(limit, 10) : 50;
    return this.messagingService.getSupportMessages(targetUserId, limitNumber);
  }

  @Post('support/read')
  async markSupportRead(@Request() req) {
    await this.messagingService.markSupportMessagesAsRead(req.user.userId);
    return { success: true };
  }
}

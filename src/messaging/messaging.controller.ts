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
    return this.messagingService.getConversation(req.user.userId, userId, limitNumber);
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
}
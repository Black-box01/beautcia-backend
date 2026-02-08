import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  UseGuards,
  Request,
  Query,
  ForbiddenException,
} from '@nestjs/common';
import { SupportService } from './support.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('support')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post('message')
  @UseGuards(JwtAuthGuard)
  async createSupportMessage(
    @Request() req,
    @Body('message') message: string,
    @Body('priority') priority: string = 'normal',
  ) {
    return await this.supportService.createSupportMessage(
      req.user.userId,
      message,
      priority,
    );
  }

  @Get('messages')
  @UseGuards(JwtAuthGuard)
  async getUserMessages(
    @Request() req,
    @Query('page') page: string = '1',
    @Query('limit') limit: string = '10',
  ) {
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    return await this.supportService.getUserSupportMessages(
      req.user.userId,
      pageNum,
      limitNum,
    );
  }

  @Get('messages/unread-count')
  @UseGuards(JwtAuthGuard)
  async getUserUnreadCount(@Request() req) {
    return await this.supportService.getUserUnreadCount(req.user.userId);
  }

  @Post('messages/read')
  @UseGuards(JwtAuthGuard)
  async markMessagesAsRead(@Request() req) {
    return await this.supportService.markMessagesAsRead(req.user.userId);
  }

  // Admin routes for customer support
  @Get('admin/messages')
  @UseGuards(JwtAuthGuard)
  async getAllMessages(
    @Request() req,
    @Query('page') page: string = '1',
    @Query('limit') limit: string = '10',
    @Query('isRead') isRead?: string,
    @Query('priority') priority?: string,
  ) {
    // Check if user is admin/support staff
    const userRole = req.user.role?.toLowerCase() || '';
    if (!['admin', 'support'].includes(userRole)) {
      console.log(`Access denied for user ${req.user.userId} with role ${userRole}`);
      throw new ForbiddenException('Admin access required');
    }

    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const isReadBool =
      isRead !== undefined ? isRead.toLowerCase() === 'true' : undefined;

    return await this.supportService.getAllSupportMessages(
      pageNum,
      limitNum,
      isReadBool,
      priority,
    );
  }

  @Get('admin/messages/unread-count')
  @UseGuards(JwtAuthGuard)
  async getUnreadCount(@Request() req) {
    // Check if user is admin/support staff
    const userRole = req.user.role?.toLowerCase() || '';
    if (!['admin', 'support'].includes(userRole)) {
      throw new Error('Unauthorized: Admin access required');
    }

    return await this.supportService.getUnreadCount();
  }

  @Get('admin/message/:id')
  @UseGuards(JwtAuthGuard)
  async getMessageById(@Request() req, @Param('id') id: string) {
    // Check if user is admin/support staff
    const userRole = req.user.role?.toLowerCase() || '';
    if (!['admin', 'support'].includes(userRole)) {
      throw new Error('Unauthorized: Admin access required');
    }

    return await this.supportService.getSupportMessageById(id);
  }

  @Put('admin/message/:id')
  @UseGuards(JwtAuthGuard)
  async updateMessage(
    @Request() req,
    @Param('id') id: string,
    @Body('isRead') isRead?: boolean,
    @Body('priority') priority?: string,
  ) {
    // Check if user is admin/support staff
    const userRole = req.user.role?.toLowerCase() || '';
    if (!['admin', 'support'].includes(userRole)) {
      throw new Error('Unauthorized: Admin access required');
    }

    return await this.supportService.updateSupportMessage(id, {
      isRead,
      priority,
    });
  }

  @Delete('admin/message/:id')
  @UseGuards(JwtAuthGuard)
  async deleteMessage(@Request() req, @Param('id') id: string) {
    // Check if user is admin/support staff
    const userRole = req.user.role?.toLowerCase() || '';
    if (!['admin', 'support'].includes(userRole)) {
      throw new ForbiddenException('Admin access required');
    }

    return await this.supportService.deleteSupportMessage(id);
  }
}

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
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { StaffService } from '.';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('staff')
@UseGuards(JwtAuthGuard)
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @Get('business/:businessId')
  async findAllByBusiness(@Param('businessId') businessId: string) {
    return this.staffService.findAllByBusiness(businessId);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.staffService.findOne(id);
  }

  @Post('business/:businessId')
  @UsePipes(new ValidationPipe())
  async create(@Param('businessId') businessId: string, @Body() data: any, @Request() req) {
    // Check if user owns the business
    const business = await this.staffService['prisma'].business.findUnique({
      where: { id: businessId },
    });

    if (!business || business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.staffService.create(businessId, data);
  }

  @Put(':id')
  @UsePipes(new ValidationPipe())
  async update(@Param('id') id: string, @Body() data: any, @Request() req) {
    // Check if user owns the business that the staff belongs to
    const staff = await this.staffService['prisma'].staff.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!staff || staff.business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.staffService.update(id, data);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Request() req) {
    // Check if user owns the business that the staff belongs to
    const staff = await this.staffService['prisma'].staff.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!staff || staff.business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.staffService.remove(id);
  }

  @Post(':id/assign/:userId')
  async assignToUser(@Param('id') id: string, @Param('userId') userId: string, @Request() req) {
    // Check if user owns the business that the staff belongs to
    const staff = await this.staffService['prisma'].staff.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!staff || staff.business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.staffService.assignToUser(id, userId);
  }
}
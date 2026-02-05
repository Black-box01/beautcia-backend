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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { StaffService } from './staff.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('staff')
// @UseGuards(JwtAuthGuard) // Temporarily disabled for admin dashboard
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  // Admin endpoint - get ALL staff without restrictions
  @Get()
  async findAll() {
    return this.staffService.findAll();
  }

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
  async create(
    @Param('businessId') businessId: string,
    @Body() data: any,
    @Request() req,
  ) {
    // Check if user owns the business
    const business = await this.staffService.findBusinessById(businessId);

    const isAdmin = !req.user || !req.user.userId;

    if (!business) {
      throw new Error('Business not found');
    }

    if (!isAdmin && business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.staffService.create(businessId, data);
  }

  @Put(':id')
  @UsePipes(new ValidationPipe())
  async update(@Param('id') id: string, @Body() data: any, @Request() req) {
    // Check if user owns the business that the staff belongs to
    const staff = await this.staffService.findStaffWithBusiness(id);

    const isAdmin = !req.user || !req.user.userId;

    if (!staff) {
      throw new Error('Staff not found');
    }

    if (!isAdmin && staff.business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.staffService.update(id, data);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Request() req) {
    // Check if user owns the business that the staff belongs to
    const staff = await this.staffService.findStaffWithBusiness(id);

    const isAdmin = !req.user || !req.user.userId;

    if (!staff) {
      throw new Error('Staff not found');
    }

    if (!isAdmin && staff.business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.staffService.remove(id);
  }

  @Post(':id/assign/:userId')
  async assignToUser(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Request() req,
  ) {
    // Check if user owns the business that the staff belongs to
    const staff = await this.staffService.findStaffWithBusiness(id);

    const isAdmin = !req.user || !req.user.userId;

    if (!staff) {
      throw new Error('Staff not found');
    }

    if (!isAdmin && staff.business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.staffService.assignToUser(id, userId);
  }

  @Post(':id/image')
  @UseInterceptors(FileInterceptor('image'))
  async uploadStaffImage(
    @Param('id') id: string,
    @UploadedFile() image: any,
    @Request() req,
  ) {
    // Check if user owns the business that the staff belongs to
    const staff = await this.staffService.findStaffWithBusiness(id);

    const isAdmin = !req.user || !req.user.userId;

    if (!staff) {
      throw new Error('Staff not found');
    }

    if (!isAdmin && staff.business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    if (!image) {
      throw new Error('No image provided');
    }

    // Upload image to Cloudinary
    const uploadResult = await this.staffService.uploadStaffImage(image);

    // Update staff profile with image URL
    const updatedStaff = await this.staffService.updateStaffProfileImage(
      id,
      uploadResult.url,
    );

    return {
      message: 'Staff image uploaded successfully',
      profileImageUrl: uploadResult.url,
      staff: updatedStaff,
    };
  }
}

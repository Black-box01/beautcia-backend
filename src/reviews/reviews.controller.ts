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
import { ReviewsService } from './reviews.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('reviews')
// @UseGuards(JwtAuthGuard) // Temporarily disabled for admin dashboard
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  // Admin endpoint - get ALL reviews without restrictions
  @Get()
  async findAll() {
    return this.reviewsService.findAll();
  }

  @Get('business/:businessId')
  async findByBusiness(@Param('businessId') businessId: string) {
    return this.reviewsService.findByBusiness(businessId);
  }

  @Get('service/:serviceId')
  async findByService(@Param('serviceId') serviceId: string) {
    return this.reviewsService.findByService(serviceId);
  }

  @Post('business/:businessId')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe())
  async createBusinessReview(
    @Param('businessId') businessId: string,
    @Body('rating') rating: number,
    @Body('comment') comment: string,
    @Request() req,
  ) {
    return this.reviewsService.createBusinessReview(
      req.user.userId,
      businessId,
      rating,
      comment,
    );
  }

  // Admin endpoint - create review on behalf of any client (bypasses booking check)
  @Post('admin/business/:businessId')
  @UsePipes(new ValidationPipe())
  async adminCreateBusinessReview(
    @Param('businessId') businessId: string,
    @Body('rating') rating: number,
    @Body('comment') comment: string,
    @Body('clientId') clientId: string,
  ) {
    return this.reviewsService.createAdminBusinessReview(
      clientId,
      businessId,
      rating,
      comment,
    );
  }

  @Post('service/:serviceId')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe())
  async createServiceReview(
    @Param('serviceId') serviceId: string,
    @Body('rating') rating: number,
    @Body('comment') comment: string,
    @Request() req,
  ) {
    return this.reviewsService.createServiceReview(
      req.user.userId,
      serviceId,
      rating,
      comment,
    );
  }

  @Put(':id')
  async updateReview(@Param('id') id: string, @Body() data: any) {
    return this.reviewsService.update(id, data);
  }

  @Delete(':id')
  async deleteReview(@Param('id') id: string) {
    return this.reviewsService.remove(id);
  }
}

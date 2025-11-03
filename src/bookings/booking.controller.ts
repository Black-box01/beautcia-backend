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
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { BookingService } from './booking.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('bookings')
@UseGuards(JwtAuthGuard)
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Get('my-bookings')
  async findAllForClient(@Request() req) {
    return this.bookingService.findAllForClient(req.user.userId);
  }

  @Get('business/:businessId')
  async findAllForBusiness(@Param('businessId') businessId: string, @Request() req) {
    // Check if user owns the business
    const business = await this.bookingService['prisma'].business.findUnique({
      where: { id: businessId },
    });

    if (!business || business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.bookingService.findAllForBusiness(businessId);
  }

  @Get('staff/:staffId')
  async findAllForStaff(@Param('staffId') staffId: string, @Request() req) {
    // Check if user is the staff member or business owner
    const staff = await this.bookingService['prisma'].staff.findUnique({
      where: { id: staffId },
      include: { business: true },
    });

    if (!staff || (staff.userId !== req.user.userId && staff.business.ownerId !== req.user.userId)) {
      throw new Error('Unauthorized');
    }

    return this.bookingService.findAllForStaff(staffId);
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @Request() req) {
    return this.bookingService.findOne(id, req.user.userId);
  }

  @Post()
  @UsePipes(new ValidationPipe())
  async create(@Body() createBookingDto: CreateBookingDto, @Request() req) {
    return this.bookingService.create(req.user.userId, createBookingDto);
  }

  @Put(':id')
  @UsePipes(new ValidationPipe())
  async update(
    @Param('id') id: string,
    @Body() updateBookingDto: UpdateBookingDto,
    @Request() req,
  ) {
    return this.bookingService.update(id, req.user.userId, updateBookingDto);
  }

  @Put(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @Request() req,
  ) {
    return this.bookingService.updateStatus(id, req.user.userId, status);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Request() req) {
    return this.bookingService.remove(id, req.user.userId);
  }
}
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
import { DatabaseService } from '../database/database.service';

@Controller('bookings')
@UseGuards(JwtAuthGuard)
export class BookingController {
  constructor(
    private readonly bookingService: BookingService,
    private readonly databaseService: DatabaseService
  ) {}

  @Get('my-bookings')
  async findAllForClient(@Request() req) {
    return this.bookingService.findAllForClient(req.user.userId);
  }

  @Get('business/:businessId')
  async findAllForBusiness(@Param('businessId') businessId: string, @Request() req) {
    // Check if user owns the business
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [businessId]
    );

    if (businesses.length === 0 || businesses[0].ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.bookingService.findAllForBusiness(businessId);
  }

  @Get('staff/:staffId')
  async findAllForStaff(@Param('staffId') staffId: string, @Request() req) {
    // Check if user is the staff member or business owner
    const staff = await this.databaseService.query(
      `SELECT s.*, b."ownerId" as "businessOwnerId"
       FROM "Staff" s
       JOIN "Business" b ON s."businessId" = b.id
       WHERE s.id = $1`,
      [staffId]
    );

    if (staff.length === 0) {
      throw new Error('Staff not found');
    }

    const staffMember = staff[0];
    
    if (staffMember.userId !== req.user.userId && staffMember.businessOwnerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.bookingService.findAllForStaff(staffId);
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @Request() req) {
    return this.bookingService.findOne(id, req.user.userId);
  }

  @Post()
  async create(@Body() createBookingDto: CreateBookingDto, @Request() req) {
    console.log('Received booking creation request:', createBookingDto);
    console.log('User ID:', req.user.userId);
    console.log('Full request user object:', req.user);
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

  @Put(':id/cancel')
  async cancelBooking(
    @Param('id') id: string,
    @Request() req,
  ) {
    return this.bookingService.cancelBooking(id, req.user.userId);
  }

  @Put(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @Request() req,
  ) {
    return this.bookingService.updateStatus(id, req.user.userId, status);
  }

  @Put(':id/complete')
  async markAsCompleted(
    @Param('id') id: string,
    @Request() req,
  ) {
    return this.bookingService.markAsCompleted(id, req.user.userId);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Request() req) {
    return this.bookingService.remove(id, req.user.userId);
  }
}
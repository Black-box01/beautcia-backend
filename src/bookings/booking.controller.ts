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
  ForbiddenException,
} from '@nestjs/common';
import { BookingService } from './booking.service';
import { ReschedulingService } from './rescheduling.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { DatabaseService } from '../database/database.service';

@Controller('bookings')
export class BookingController {
  constructor(
    private readonly bookingService: BookingService,
    private readonly databaseService: DatabaseService,
    private readonly reschedulingService: ReschedulingService,
  ) {}

  // Admin endpoint - get ALL bookings without restrictions
  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  async findAll() {
    const bookings = await this.databaseService.query(
      `SELECT b.*, 
              u.name as "clientName", u.email as "clientEmail", u.role as "clientRole",
              bus.name as "businessName", bus.email as "businessEmail", bus.phone as "businessPhone", bus.address as "businessAddress",
              srv.name as "serviceName", srv.price as "serviceCurrentPrice", srv.category as "serviceCategory",
              st.name as "staffName", st.title as "staffTitle"
       FROM "Booking" b
       LEFT JOIN "User" u ON b."clientId" = u.id
       LEFT JOIN "Business" bus ON b."businessId" = bus.id
       LEFT JOIN "Service" srv ON b."serviceId" = srv.id
       LEFT JOIN "Staff" st ON b."staffId" = st.id
       ORDER BY b."createdAt" DESC`,
    );

    // Structure the data for the frontend
    return bookings.map((booking) => ({
      ...booking,
      client: booking.clientId
        ? {
            id: booking.clientId,
            name: booking.clientName,
            email: booking.clientEmail,
            role: booking.clientRole,
          }
        : null,
      business: booking.businessId
        ? {
            id: booking.businessId,
            name: booking.businessName,
            email: booking.businessEmail,
            phone: booking.businessPhone,
            address: booking.businessAddress,
          }
        : null,
      service: booking.serviceId
        ? {
            id: booking.serviceId,
            name: booking.serviceName,
            price: booking.servicePrice,
            category: booking.serviceCategory,
          }
        : null,
      staff: booking.staffId
        ? {
            id: booking.staffId,
            name: booking.staffName,
            title: booking.staffTitle,
          }
        : null,
    }));
  }

  @Get('declined')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  async findAllDeclined() {
    try {
      return this.bookingService.findAllDeclined();
    } catch (error) {
      console.error('[Declined Appointments] Error:', error);
      throw error;
    }
  }

  @Get('my-bookings')
  @UseGuards(JwtAuthGuard)
  async findAllForClient(@Request() req) {
    return this.bookingService.findAllForClient(req.user.userId);
  }

  @Get('business/:businessId')
  @UseGuards(JwtAuthGuard)
  async findAllForBusiness(
    @Param('businessId') businessId: string,
    @Request() req,
  ) {
    try {
      console.log(
        `[BookingController] Fetching bookings for business: ${businessId}`,
      );
      console.log(
        `[BookingController] User ID from token: ${req.user?.userId}`,
      );

      // Check if user owns the business
      const businesses = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [businessId],
      );

      const isAdmin = ['admin', 'super_admin'].includes(req.user?.role);

      if (businesses.length === 0) {
        console.error(`[BookingController] Business not found: ${businessId}`);
        throw new Error('Business not found');
      }

      if (!isAdmin && businesses[0].ownerId !== req.user.userId) {
        console.error(
          `[BookingController] Unauthorized access. Business owner: ${businesses[0].ownerId}, User: ${req.user.userId}`,
        );
        throw new Error('Unauthorized');
      }

      console.log(
        `[BookingController] Authorization successful, fetching bookings...`,
      );
      const result = await this.bookingService.findAllForBusiness(businessId);
      console.log(
        `[BookingController] Successfully fetched ${result?.length || 0} bookings`,
      );
      return result;
    } catch (error) {
      console.error(`[BookingController] Error in findAllForBusiness:`, error);
      console.error(`[BookingController] Error stack:`, error.stack);
      throw error;
    }
  }

  @Get('staff/:staffId')
  @UseGuards(JwtAuthGuard)
  async findAllForStaff(@Param('staffId') staffId: string, @Request() req) {
    // Check if user is the staff member or business owner
    const staff = await this.databaseService.query(
      `SELECT s.*, b."ownerId" as "businessOwnerId"
       FROM "Staff" s
       JOIN "Business" b ON s."businessId" = b.id
       WHERE s.id = $1`,
      [staffId],
    );

    const isAdmin = ['admin', 'super_admin'].includes(req.user?.role);

    if (staff.length === 0) {
      throw new Error('Staff not found');
    }

    const staffMember = staff[0];

    if (
      !isAdmin &&
      staffMember.userId !== req.user.userId &&
      staffMember.businessOwnerId !== req.user.userId
    ) {
      throw new Error('Unauthorized');
    }

    return this.bookingService.findAllForStaff(staffId);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  async findOne(@Param('id') id: string, @Request() req) {
    return this.bookingService.findOne(id, req.user.userId, req.user.role);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  async create(@Body() createBookingDto: CreateBookingDto, @Request() req) {
    console.log('Received booking creation request:', createBookingDto);
    console.log('User ID:', req.user.userId);
    console.log('Full request user object:', req.user);
    return this.bookingService.create(req.user.userId, createBookingDto);
  }

  // Admin endpoint - create booking on behalf of any client
  @Post('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  @UsePipes(new ValidationPipe())
  async adminCreate(
    @Body() createBookingDto: CreateBookingDto & { clientId: string },
  ) {
    const { clientId, ...bookingData } = createBookingDto;
    return this.bookingService.create(
      clientId,
      bookingData as CreateBookingDto,
    );
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe())
  async update(
    @Param('id') id: string,
    @Body() updateBookingDto: UpdateBookingDto,
    @Request() req,
  ) {
    return this.bookingService.update(
      id,
      req.user.userId,
      updateBookingDto,
      req.user.role,
    );
  }

  @Put(':id/cancel')
  @UseGuards(JwtAuthGuard)
  async cancelBooking(@Param('id') id: string, @Request() req) {
    return this.bookingService.cancelBooking(
      id,
      req.user.userId,
      req.user.role,
    );
  }

  @Put(':id/status')
  @UseGuards(JwtAuthGuard)
  async updateStatus(
    @Param('id') id: string,
    @Body() body: { status: string; reason?: string },
    @Request() req,
  ) {
    return this.bookingService.updateStatus(
      id,
      req.user.userId,
      body.status,
      body.reason,
      req.user.role,
    );
  }

  @Put(':id/accept')
  @UseGuards(JwtAuthGuard)
  async acceptBooking(@Param('id') id: string, @Request() req) {
    return this.bookingService.acceptBooking(id, req.user.userId);
  }

  @Put(':id/decline')
  @UseGuards(JwtAuthGuard)
  async declineBooking(
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @Request() req,
  ) {
    return this.bookingService.declineBooking(
      id,
      req.user.userId,
      body.reason,
      req.user.role,
    );
  }

  @Put(':id/receive-payment')
  @UseGuards(JwtAuthGuard)
  async receivePayment(@Param('id') id: string, @Request() req) {
    return this.bookingService.receivePayment(
      id,
      req.user.userId,
      req.user.role,
    );
  }

  @Put(':id/complete')
  @UseGuards(JwtAuthGuard)
  async markAsCompleted(@Param('id') id: string, @Request() req) {
    return this.bookingService.markAsCompleted(
      id,
      req.user.userId,
      req.user.role,
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  async remove(@Param('id') id: string, @Request() req) {
    return this.bookingService.remove(id, req.user.userId, req.user.role);
  }

  // New rescheduling workflow endpoints
  @Post(':id/reschedule-propose')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe())
  async proposeReschedule(
    @Param('id') id: string,
    @Body() body: { proposedDate: string; reason?: string },
    @Request() req,
  ) {
    const userId = req.user.userId;
    const userRole = req.user.role;
    return this.reschedulingService.proposeReschedule(
      id,
      userId,
      userRole,
      body.proposedDate,
      body.reason,
    );
  }

  @Post(':id/reschedule-respond')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe())
  async respondToReschedule(
    @Param('id') id: string,
    @Body()
    body: {
      response: 'accept' | 'reject' | 'counter';
      counterProposalDate?: string;
      reason?: string;
    },
    @Request() req,
  ) {
    const userId = req.user.userId;
    const userRole = req.user.role;

    // Map 'counter' to the service's expected format
    const serviceResponse =
      body.response === 'counter' ? 'reject' : body.response;

    return this.reschedulingService.respondToRescheduleProposal(
      id,
      userId,
      userRole,
      serviceResponse,
      body.counterProposalDate,
      body.reason,
    );
  }

  @Get(':id/reschedule-status')
  @UseGuards(JwtAuthGuard)
  async getRescheduleStatus(@Param('id') id: string, @Request() req) {
    return this.reschedulingService.getRescheduleStatus(id);
  }

  @Post(':id/verify-code')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe())
  async verifyAppointmentCode(
    @Param('id') id: string,
    @Body()
    body: {
      code: string;
      lat?: number;
      lng?: number;
      address?: string;
      city?: string;
      state?: string;
      country?: string;
      postalCode?: string;
      accuracy?: number;
    },
    @Request() req,
  ) {
    return this.bookingService.verifyAppointmentCode(
      id,
      body.code,
      req.user.userId,
      body.lat,
      body.lng,
      body.address,
      body.city,
      body.state,
      body.country,
      body.postalCode,
      body.accuracy,
    );
  }

  // Recurring appointment payment request endpoints
  @Get('recurring-requests')
  @UseGuards(JwtAuthGuard)
  async getRecurringRequests(@Request() req) {
    return this.bookingService.getRecurringRequests(req.user.userId);
  }

  @Get('recurring-requests/pending')
  @UseGuards(JwtAuthGuard)
  async getPendingRecurringRequests(@Request() req) {
    return this.bookingService.getPendingRecurringRequests(req.user.userId);
  }

  @Post('recurring-requests/:id/approve')
  @UseGuards(JwtAuthGuard)
  async approveRecurringRequest(
    @Param('id') id: string,
    @Body('checkoutId') checkoutId: string,
    @Request() req,
  ) {
    return this.bookingService.approveRecurringRequest(
      req.user.userId,
      id,
      checkoutId,
    );
  }

  @Post('recurring-requests/:id/action')
  @UseGuards(JwtAuthGuard)
  async actionRecurringRequest(
    @Param('id') id: string,
    @Body('action') action: 'skip' | 'cancel_series',
    @Request() req,
  ) {
    return this.bookingService.actionRecurringRequest(
      req.user.userId,
      id,
      action,
    );
  }

  @Post('recurring-series/:id/cancel')
  @UseGuards(JwtAuthGuard)
  async cancelRecurringSeries(@Param('id') id: string, @Request() req) {
    return this.bookingService.cancelRecurringSeries(req.user.userId, id);
  }

  @Post(':id/client-location')
  @UseGuards(JwtAuthGuard)
  async submitClientLocation(
    @Param('id') id: string,
    @Body()
    body: {
      lat: number;
      lng: number;
      address?: string;
      city?: string;
      state?: string;
      country?: string;
      postalCode?: string;
      accuracy?: number;
    },
    @Request() req,
  ) {
    return this.bookingService.submitClientLocation(
      id,
      req.user.userId,
      body.lat,
      body.lng,
      body.address,
      body.city,
      body.state,
      body.country,
      body.postalCode,
      body.accuracy,
    );
  }

  @Get('admin/vendor-locations')
  @UseGuards(JwtAuthGuard)
  async getVendorLocations(@Request() req) {
    // Verify admin access
    const user = await this.databaseService.query(
      'SELECT role FROM "User" WHERE id = $1',
      [req.user.userId],
    );

    if (user.length === 0 || !['admin', 'super_admin'].includes(user[0].role)) {
      throw new ForbiddenException('Admin access required');
    }

    // Fetch bookings with location data
    return this.databaseService.query(
      `SELECT 
        b.id,
        b.date,
        b.status,
        b."vendorStartLat",
        b."vendorStartLng",
        b."vendorStartAddress",
        b."vendorStartCity",
        b."vendorStartState",
        b."vendorStartCountry",
        b."vendorStartPostalCode",
        b."vendorStartAccuracy",
        b."updatedAt" as "capturedAt",
        u.name as "clientName",
        u.email as "clientEmail",
        bus.name as "businessName",
        s.name as "serviceName"
       FROM "Booking" b
       LEFT JOIN "User" u ON b."clientId" = u.id
       LEFT JOIN "Business" bus ON b."businessId" = bus.id
       LEFT JOIN "Service" s ON b."serviceId" = s.id
       WHERE b."vendorStartLat" IS NOT NULL
       ORDER BY b."updatedAt" DESC`,
    );
  }

  @Get('admin/client-locations')
  @UseGuards(JwtAuthGuard)
  async getClientLocations(@Request() req) {
    // Verify admin access
    const user = await this.databaseService.query(
      'SELECT role FROM "User" WHERE id = $1',
      [req.user.userId],
    );

    if (user.length === 0 || !['admin', 'super_admin'].includes(user[0].role)) {
      throw new ForbiddenException('Admin access required');
    }

    // Fetch bookings with client location data
    return this.databaseService.query(
      `SELECT 
        b.id,
        b.date,
        b.status,
        b."clientStartLat",
        b."clientStartLng",
        b."clientStartAddress",
        b."clientStartCity",
        b."clientStartState",
        b."clientStartCountry",
        b."clientStartPostalCode",
        b."clientStartAccuracy",
        b."clientLocationCapturedAt" as "capturedAt",
        u.name as "clientName",
        u.email as "clientEmail",
        bus.name as "businessName",
        s.name as "serviceName"
       FROM "Booking" b
       LEFT JOIN "User" u ON b."clientId" = u.id
       LEFT JOIN "Business" bus ON b."businessId" = bus.id
       LEFT JOIN "Service" s ON b."serviceId" = s.id
       WHERE b."clientStartLat" IS NOT NULL
       ORDER BY b."clientLocationCapturedAt" DESC`,
    );
  }
}

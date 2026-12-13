import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { EmailService } from '../email/email.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ReceiptService } from '../email/receipt.service';
import { generateReceiptHTML, ReceiptData } from '../email/receipt-template';
import {
  generateReceiptNumber,
  generateTransactionId,
} from '../email/receipt-utils';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { BookingRefundService } from '../booking-payments/booking-refund.service';
import { BookingSettlementService } from '../booking-payments/booking-settlement.service';
import {
  calculateCancellation,
  getBookingServicePrice,
  getEffectivePlatformFeeRate,
  roundMoney,
} from '../platform-settings/commission.util';
import { normalizeRecurrence } from './recurrence.util';

const APPOINTMENT_START_REQUIRED_MESSAGE =
  'Appointments can only be started by verifying the client booking code';

@Injectable()
export class BookingService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService,
    private readonly notificationService: NotificationsService,
    private readonly receiptService: ReceiptService,
    private readonly platformSettingsService: PlatformSettingsService,
    private readonly bookingSettlementService: BookingSettlementService,
    private readonly bookingRefundService: BookingRefundService,
  ) {}

  private withoutAppointmentCode<T extends { appointmentCode?: unknown }>(
    booking: T,
  ): T {
    const safeBooking = { ...booking };
    delete safeBooking.appointmentCode;
    return safeBooking;
  }

  async create(userId: string, createBookingDto: CreateBookingDto) {
    try {
      console.log('Creating booking for user:', userId);
      console.log('Booking data:', createBookingDto);

      // First, get the service to find the business
      const services: any[] = await this.databaseService.query(
        'SELECT * FROM "Service" WHERE id = $1',
        [createBookingDto.serviceId],
      );

      if (services.length === 0) {
        throw new NotFoundException('Service not found');
      }

      const service = services[0];
      console.log('Found service:', service);

      // Get business details
      const businesses: any[] = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [service.businessId],
      );

      if (businesses.length === 0) {
        throw new NotFoundException('Business not found');
      }

      const business = businesses[0];
      console.log('Found business:', business);

      // Get client details to check balance and contact information
      const userClients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [userId],
      );

      if (userClients.length === 0) {
        throw new NotFoundException('Client not found');
      }

      const client = userClients[0];

      // Enhance notes with user contact information if available
      let enhancedNotes = createBookingDto.notes || '';
      const contactInfo: string[] = [];

      if (client.phoneNumber) {
        contactInfo.push(`Phone: ${client.phoneNumber}`);
      }

      if (client.address) {
        contactInfo.push(`Address: ${client.address}`);
      }

      if (contactInfo.length > 0) {
        const contactInfoString = contactInfo.join(' | ');
        enhancedNotes = enhancedNotes
          ? `${enhancedNotes}\nCustomer Contact: ${contactInfoString}`
          : `Customer Contact: ${contactInfoString}`;
      }

      // If staff is specified, verify they belong to the business
      if (createBookingDto.staffId) {
        const staff: any[] = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [createBookingDto.staffId],
        );

        if (staff.length === 0 || staff[0].businessId !== business.id) {
          throw new BadRequestException(
            'Staff does not belong to the business',
          );
        }
      }

      // Validate date format
      // Parse date string as local date to avoid timezone shifts
      // If date is in YYYY-MM-DD format, append time to create a proper local datetime
      let bookingDate: Date;
      if (createBookingDto.date.match(/^\d{4}-\d{2}-\d{2}$/)) {
        // Date-only format (YYYY-MM-DD), interpret as local midnight
        const [year, month, day] = createBookingDto.date.split('-').map(Number);
        bookingDate = new Date(year, month - 1, day);
      } else {
        // Full datetime format
        bookingDate = new Date(createBookingDto.date);
      }

      if (isNaN(bookingDate.getTime())) {
        throw new BadRequestException('Invalid date format');
      }

      console.log('Validated date:', bookingDate);
      // Store the date as-is (local timezone)
      const bookingDateISO = bookingDate.toISOString();
      const recurrence = normalizeRecurrence({
        isRecurring: createBookingDto.isRecurring,
        recurrenceInterval: createBookingDto.recurrenceInterval,
        recurrenceEndDate: createBookingDto.recurrenceEndDate,
        recurrencePattern: createBookingDto.recurrencePattern,
        appointmentDate: bookingDate,
      });

      // Determine and store the service price based on location preference.
      const notes = (createBookingDto.notes || '').toLowerCase();
      let servicePrice = service.price;
      if (notes.includes('home') && service.homeServicePrice != null) {
        servicePrice = service.homeServicePrice;
      } else if (
        (notes.includes('on-site') ||
          notes.includes('onsite') ||
          notes.includes('office')) &&
        service.onSitePrice != null
      ) {
        servicePrice = service.onSitePrice;
      }

      // Snapshot the configured rate before any money moves. If settings cannot
      // be read, booking creation fails instead of using a silent fallback.
      const platformFeeRate =
        await this.platformSettingsService.getCompanyProfitPercentage();

      // Check if payment is being made with user balance
      let paymentStatus = 'pending'; // Default payment status
      if (createBookingDto.paymentMethod === 'balance') {
        // Verify user has sufficient balance
        if (!client.balance || client.balance < servicePrice) {
          throw new BadRequestException('Insufficient balance for payment');
        }

        // Deduct the amount from user's balance (payment held in escrow)
        await this.databaseService.query(
          'UPDATE "User" SET "balance" = "balance" - $1 WHERE id = $2',
          [servicePrice, userId],
        );

        // Set payment status to indicate payment is held in escrow (NOT paid to business yet)
        // Business will be credited only after appointment is completed and dispute window expires
        paymentStatus = 'held_in_escrow';

        console.log(
          `Deducted ₦${servicePrice} from user balance for booking. Payment held in escrow until appointment completion.`,
        );
      }

      const awaitingGatewayPayment =
        createBookingDto.paymentMethod === 'flutterwave';
      const bookingStatus = awaitingGatewayPayment
        ? 'awaiting_payment'
        : 'pending';
      const bookingPaymentStatus = awaitingGatewayPayment
        ? 'awaiting_payment'
        : paymentStatus;
      const newBookings: any[] = await this.databaseService.query(
        `INSERT INTO "Booking" ("id", "date", "status", "paymentStatus", "notes", "clientId", "serviceId", "businessId", "staffId", "servicePrice", "serviceHomeServicePrice", "serviceOnSitePrice", "platformFeeRate", "paymentPlanPercentage", "paymentChannel", "requiresDirectPayment", "totalRecordedPayment", "isRecurring", "recurrenceInterval", "recurrenceEndDate", "recurrencePattern", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 100, $14, FALSE,
                 CASE WHEN $4 = 'held_in_escrow' THEN $10 ELSE 0 END,
                 $15, $16, $17, $18, $19, $20)
         RETURNING *`,
        [
          require('crypto').randomUUID(),
          bookingDateISO,
          bookingStatus,
          bookingPaymentStatus,
          enhancedNotes || null,
          userId,
          createBookingDto.serviceId,
          business.id,
          createBookingDto.staffId || null,
          servicePrice,
          service.homeServicePrice ?? null,
          service.onSitePrice ?? null,
          platformFeeRate,
          awaitingGatewayPayment
            ? 'flutterwave'
            : paymentStatus === 'held_in_escrow'
              ? 'wallet'
              : 'legacy',
          recurrence.isRecurring,
          recurrence.recurrenceInterval,
          recurrence.recurrenceEndDate,
          recurrence.recurrencePattern,
          new Date().toISOString(),
          new Date().toISOString(),
        ],
      );

      const booking = newBookings[0];
      console.log('Created booking:', booking);

      // Generate appointment code
      const appointmentCode = this.generateAppointmentCode();

      const updatedBookings: any[] = await this.databaseService.query(
        `UPDATE "Booking" SET "appointmentCode" = $1 WHERE id = $2 RETURNING *`,
        [appointmentCode, booking.id],
      );

      const updatedBooking = updatedBookings[0];
      console.log('Generated appointment code for booking:', booking.id);

      // Unpaid gateway bookings remain hidden from the business until verification.
      if (!awaitingGatewayPayment) {
        await this.sendAppointmentCodeNotifications(updatedBooking);
      }

      // Get related data
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [booking.clientId],
      );

      const servicesData: any[] = await this.databaseService.query(
        'SELECT * FROM "Service" WHERE id = $1',
        [booking.serviceId],
      );

      const businessesData: any[] = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [booking.businessId],
      );

      let staffData = null;
      if (booking.staffId) {
        const staff: any[] = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [booking.staffId],
        );
        staffData = staff.length > 0 ? staff[0] : null;
      }

      const result = {
        ...updatedBooking,
        client: clients.length > 0 ? clients[0] : null,
        service: servicesData.length > 0 ? servicesData[0] : null,
        business: businessesData.length > 0 ? businessesData[0] : null,
        staff: staffData,
      };

      if (!awaitingGatewayPayment) {
        await this.sendBookingNotificationToBusinessOwner(
          result,
          business,
          clients[0],
        );
        await this.sendBookingConfirmationToClient(
          result,
          business,
          clients[0],
          servicesData[0],
        );
      }

      // Send receipt email if payment was made with wallet
      if (
        createBookingDto.paymentMethod === 'balance' &&
        paymentStatus === 'held_in_escrow'
      ) {
        // Pass the calculated servicePrice to the receipt email function
        this.sendReceiptEmail(
          result,
          clients[0],
          servicesData[0],
          businessesData[0],
          servicePrice,
        ).catch((err) => {
          console.error('Failed to send receipt email:', err);
        });
      }

      return result;
    } catch (error) {
      console.error('Error creating booking:', error);
      throw error;
    }
  }

  async findAllDeclined() {
    // Get declined appointments from DeclinedAppointment table
    const declinedAppointments = await this.databaseService.query(
      `SELECT 
              da.id,
              da."bookingId",
              da."businessId",
              da."clientId",
              da.reason,
              da."createdAt",
              da."createdAt" as "updatedAt",
              b.date as "bookingDate",
              b.status as "bookingStatus",
              bus.name as "businessName", bus.email as "businessEmail", bus.phone as "businessPhone",
              u.name as "clientName", u.email as "clientEmail", u."phoneNumber" as "clientPhone",
              'business_declined' as "declineType"
       FROM "DeclinedAppointment" da
       LEFT JOIN "Booking" b ON da."bookingId" = b.id
       LEFT JOIN "Business" bus ON da."businessId" = bus.id
       LEFT JOIN "User" u ON da."clientId" = u.id
       
       UNION ALL
       
       -- Get cancelled/declined bookings from Booking table
       SELECT 
              b.id as id,
              b.id as "bookingId",
              b."businessId",
              b."clientId",
              b."cancellationReason" as reason,
              b."createdAt",
              b."updatedAt",
              b.date as "bookingDate",
              b.status as "bookingStatus",
              bus.name as "businessName", bus.email as "businessEmail", bus.phone as "businessPhone",
              u.name as "clientName", u.email as "clientEmail", u."phoneNumber" as "clientPhone",
              'client_cancelled' as "declineType"
       FROM "Booking" b
       LEFT JOIN "Business" bus ON b."businessId" = bus.id
       LEFT JOIN "User" u ON b."clientId" = u.id
       WHERE b.status IN ('cancelled', 'declined')
       
       ORDER BY "createdAt" DESC`,
    );

    console.log(
      `[Declined Appointments] Found ${declinedAppointments.length} declined/cancelled appointments`,
    );

    return declinedAppointments;
  }

  async findAllForClient(userId: string) {
    const bookings: any[] = await this.databaseService.query(
      `SELECT b.*, 
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName", s.description as "serviceDescription", 
              s.category as "serviceCategory", s.price as "serviceCurrentPrice",
              s.duration as "serviceDuration", s."imageUrl" as "serviceImageUrl",
              s."onSitePrice" as "serviceCurrentOnSitePrice", s."homeServicePrice" as "serviceCurrentHomeServicePrice",
              bus.name as "businessName", bus.description as "businessDescription",
              bus.address as "businessAddress", bus.phone as "businessPhone",
              bus.email as "businessEmail", bus.website as "businessWebsite",
              bus."openingHours" as "businessOpeningHours", bus.location as "businessLocation",
              bus.rating as "businessRating", bus."reviewCount" as "businessReviewCount",
              bus."profileImageUrl" as "businessProfileImageUrl",
              st.name as "staffName", st.title as "staffTitle",
              st.specialization as "staffSpecialization", st.rating as "staffRating",
              st."reviewCount" as "staffReviewCount", st."profileImageUrl" as "staffProfileImageUrl"
       FROM "Booking" b
       JOIN "User" u ON b."clientId" = u.id
       JOIN "Service" s ON b."serviceId" = s.id
       JOIN "Business" bus ON b."businessId" = bus.id
       LEFT JOIN "Staff" st ON b."staffId" = st.id
       WHERE b."clientId" = $1
       ORDER BY b.date ASC`,
      [userId],
    );

    console.log(
      `[Bookings] Found ${bookings.length} bookings for client ${userId}`,
    );
    if (bookings.length > 0) {
      // Log reschedule fields for debugging
      const bookingWithReschedule = bookings.find(
        (b) => b.rescheduleProposalStatus === 'pending',
      );
      if (bookingWithReschedule) {
        console.log('[Bookings] Booking with pending reschedule:', {
          id: bookingWithReschedule.id,
          rescheduleProposedBy: bookingWithReschedule.rescheduleProposedBy,
          rescheduleProposalStatus:
            bookingWithReschedule.rescheduleProposalStatus,
          rescheduleProposedDate: bookingWithReschedule.rescheduleProposedDate,
        });
      }
    }

    // Add related data
    const bookingsWithDetails = await Promise.all(
      bookings.map(async (booking) => {
        return {
          ...booking,
          client: {
            id: booking.clientId,
            email: booking.clientEmail,
            name: booking.clientName,
            role: 'client',
          },
          service: {
            id: booking.serviceId,
            name: booking.serviceName,
            description: booking.serviceDescription,
            category: booking.serviceCategory,
            price: booking.servicePrice,
            duration: booking.serviceDuration,
            imageUrl: booking.serviceImageUrl,
            onSitePrice: booking.serviceOnSitePrice,
            homeServicePrice: booking.serviceHomeServicePrice,
          },
          business: {
            id: booking.businessId,
            name: booking.businessName,
            description: booking.businessDescription,
            address: booking.businessAddress,
            phone: booking.businessPhone,
            email: booking.businessEmail,
            website: booking.businessWebsite,
            openingHours: booking.businessOpeningHours,
            location: booking.businessLocation,
            rating: booking.businessRating,
            reviewCount: booking.businessReviewCount,
            profileImageUrl: booking.businessProfileImageUrl,
          },
          staff: booking.staffId
            ? {
                id: booking.staffId,
                name: booking.staffName,
                title: booking.staffTitle,
                specialization: booking.staffSpecialization,
                rating: booking.staffRating,
                reviewCount: booking.staffReviewCount,
                profileImageUrl: booking.staffProfileImageUrl,
              }
            : null,
        };
      }),
    );

    return bookingsWithDetails;
  }

  async findAllForBusiness(businessId: string) {
    try {
      console.log(
        `[BookingService] Querying bookings for business: ${businessId}`,
      );

      const bookings: any[] = await this.databaseService.query(
        `SELECT b.*, 
                u.email as "clientEmail", u.name as "clientName",
                s.name as "serviceName", s.description as "serviceDescription", 
                s.category as "serviceCategory", s.price as "serviceCurrentPrice",
                s.duration as "serviceDuration", s."imageUrl" as "serviceImageUrl",
                s."onSitePrice" as "serviceCurrentOnSitePrice", s."homeServicePrice" as "serviceCurrentHomeServicePrice",
                st.name as "staffName"
         FROM "Booking" b
         JOIN "User" u ON b."clientId" = u.id
         JOIN "Service" s ON b."serviceId" = s.id
         LEFT JOIN "Staff" st ON b."staffId" = st.id
         WHERE b."businessId" = $1
           AND b.status <> 'awaiting_payment'
         ORDER BY b.date ASC`,
        [businessId],
      );

      console.log(
        `[BookingService] Raw query returned ${bookings?.length || 0} bookings`,
      );

      // Every DatabaseService.query is a Neon HTTP round-trip: fetch the
      // single business row ONCE and batch the pending-report counts in one
      // grouped query, instead of 2N per-booking queries in the old loop.
      const [businessRows, reportCounts] = await Promise.all([
        this.databaseService.query('SELECT * FROM "Business" WHERE id = $1', [
          businessId,
        ]),
        bookings.length > 0
          ? this.databaseService.query(
              `SELECT "bookingId", COUNT(*)::int AS count FROM "Report"
               WHERE "bookingId" = ANY($1) AND status = $2
               GROUP BY "bookingId"`,
              [bookings.map((b) => b.id), 'pending'],
            )
          : Promise.resolve([] as any[]),
      ]);
      const business = businessRows.length > 0 ? businessRows[0] : null;
      const pendingReportByBooking = new Map<string, number>(
        reportCounts.map((r: any) => [String(r.bookingId), r.count]),
      );

      // Add related data
      const bookingsWithDetails = await Promise.all(
        bookings.map(async (booking) => {
          const hasPendingReport =
            (pendingReportByBooking.get(String(booking.id)) ?? 0) > 0;

          return {
            ...this.withoutAppointmentCode(booking),
            hasPendingReport,
            client: {
              id: booking.clientId,
              email: booking.clientEmail,
              name: booking.clientName,
              role: 'client',
            },
            service: {
              id: booking.serviceId,
              name: booking.serviceName,
              description: booking.serviceDescription,
              category: booking.serviceCategory,
              price: booking.servicePrice,
              duration: booking.serviceDuration,
              imageUrl: booking.serviceImageUrl,
              onSitePrice: booking.serviceOnSitePrice,
              homeServicePrice: booking.serviceHomeServicePrice,
            },
            business,
            staff: booking.staffId
              ? {
                  id: booking.staffId,
                  name: booking.staffName,
                }
              : null,
          };
        }),
      );

      console.log(
        `[BookingService] Successfully processed ${bookingsWithDetails.length} bookings with details`,
      );
      return bookingsWithDetails;
    } catch (error) {
      const details = error as { stack?: string; message?: string };
      console.error(`[BookingService] Error in findAllForBusiness:`, error);
      console.error(`[BookingService] Error stack:`, details.stack);
      console.error(`[BookingService] Error message:`, details.message);
      throw error;
    }
  }

  async findAllForStaff(staffId: string) {
    const bookings: any[] = await this.databaseService.query(
      `SELECT b.*, 
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName", s.description as "serviceDescription", 
              s.category as "serviceCategory", s.price as "serviceCurrentPrice",
              s.duration as "serviceDuration", s."imageUrl" as "serviceImageUrl",
              s."onSitePrice" as "serviceCurrentOnSitePrice", s."homeServicePrice" as "serviceCurrentHomeServicePrice",
              bus.name as "businessName"
       FROM "Booking" b
       JOIN "User" u ON b."clientId" = u.id
       JOIN "Service" s ON b."serviceId" = s.id
       JOIN "Business" bus ON b."businessId" = bus.id
       WHERE b."staffId" = $1
         AND b.status <> 'awaiting_payment'
       ORDER BY b.date ASC`,
      [staffId],
    );

    // Add related data
    const bookingsWithDetails = await Promise.all(
      bookings.map(async (booking) => {
        const staff: any[] = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [booking.staffId],
        );

        return {
          ...this.withoutAppointmentCode(booking),
          client: {
            id: booking.clientId,
            email: booking.clientEmail,
            name: booking.clientName,
            role: 'client',
          },
          service: {
            id: booking.serviceId,
            name: booking.serviceName,
            description: booking.serviceDescription,
            category: booking.serviceCategory,
            price: booking.servicePrice,
            duration: booking.serviceDuration,
            imageUrl: booking.serviceImageUrl,
            onSitePrice: booking.serviceOnSitePrice,
            homeServicePrice: booking.serviceHomeServicePrice,
          },
          business: {
            id: booking.businessId,
            name: booking.businessName,
          },
          staff: staff.length > 0 ? staff[0] : null,
        };
      }),
    );

    return bookingsWithDetails;
  }

  async findOne(id: string, userId: string, role?: string) {
    const bookings: any[] = await this.databaseService.query(
      `SELECT b.*, 
              bus."ownerId" as "businessOwnerId",
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName", s.description as "serviceDescription", 
              s.category as "serviceCategory", s.price as "serviceCurrentPrice",
              s.duration as "serviceDuration", s."imageUrl" as "serviceImageUrl",
              s."onSitePrice" as "serviceCurrentOnSitePrice", s."homeServicePrice" as "serviceCurrentHomeServicePrice",
              bus.name as "businessName", bus.description as "businessDescription",
              bus.address as "businessAddress", bus.phone as "businessPhone",
              bus.email as "businessEmail", bus.website as "businessWebsite",
              bus."openingHours" as "businessOpeningHours", bus.location as "businessLocation",
              bus.rating as "businessRating", bus."reviewCount" as "businessReviewCount",
              bus."profileImageUrl" as "businessProfileImageUrl",
              st.name as "staffName", st.title as "staffTitle",
              st.specialization as "staffSpecialization", st.rating as "staffRating",
              st."reviewCount" as "staffReviewCount", st."profileImageUrl" as "staffProfileImageUrl"
       FROM "Booking" b
       JOIN "User" u ON b."clientId" = u.id
       JOIN "Service" s ON b."serviceId" = s.id
       JOIN "Business" bus ON b."businessId" = bus.id
       LEFT JOIN "Staff" st ON b."staffId" = st.id
       WHERE b.id = $1`,
      [id],
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];

    const normalizedRole = role?.toLowerCase();
    const isAdmin =
      normalizedRole === 'admin' || normalizedRole === 'super_admin';
    if (
      !isAdmin &&
      booking.clientId !== userId &&
      booking.businessOwnerId !== userId &&
      booking.staffId !== userId
    ) {
      throw new BadRequestException('Unauthorized to view this booking');
    }

    // Get related data
    const clients: any[] = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [booking.clientId],
    );

    const services: any[] = await this.databaseService.query(
      'SELECT * FROM "Service" WHERE id = $1',
      [booking.serviceId],
    );

    const businesses: any[] = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [booking.businessId],
    );

    let staffData = null;
    if (booking.staffId) {
      const staff: any[] = await this.databaseService.query(
        'SELECT * FROM "Staff" WHERE id = $1',
        [booking.staffId],
      );
      staffData = staff.length > 0 ? staff[0] : null;
    }

    const canViewAppointmentCode = isAdmin || booking.clientId === userId;
    const responseBooking = canViewAppointmentCode
      ? booking
      : this.withoutAppointmentCode(booking);

    return {
      ...responseBooking,
      client: clients.length > 0 ? clients[0] : null,
      service: services.length > 0 ? services[0] : null,
      business: businesses.length > 0 ? businesses[0] : null,
      staff: staffData,
    };
  }

  async update(
    id: string,
    userId: string,
    updateBookingDto: UpdateBookingDto,
    role?: string,
  ) {
    // First, get the booking to check permissions
    const bookings: any[] = await this.databaseService.query(
      `SELECT b.*, bus."ownerId" as "businessOwnerId"
       FROM "Booking" b
       JOIN "Business" bus ON b."businessId" = bus.id
       WHERE b.id = $1`,
      [id],
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];

    // Check if user has permission to update the booking
    // Business owner can update all fields
    // Client can only update recurring appointment settings
    const isBusinessOwner = booking.businessOwnerId === userId;
    const isClient = booking.clientId === userId;
    const normalizedRole = role?.toLowerCase();
    const isAdmin =
      normalizedRole === 'admin' || normalizedRole === 'super_admin';

    // Determine if only recurring appointment fields are being updated
    const hasRecurringFieldsOnly =
      (updateBookingDto.isRecurring !== undefined ||
        updateBookingDto.recurrenceInterval !== undefined ||
        updateBookingDto.recurrenceEndDate !== undefined ||
        updateBookingDto.recurrencePattern !== undefined) &&
      !updateBookingDto.date &&
      !updateBookingDto.status &&
      !updateBookingDto.notes &&
      !updateBookingDto.staffId;

    // Allow admin, business owner, or client (only recurring fields)
    if (
      !isAdmin &&
      !isBusinessOwner &&
      (!isClient || !hasRecurringFieldsOnly)
    ) {
      throw new BadRequestException('Unauthorized to update this booking');
    }

    if ((updateBookingDto.status as string | undefined) === 'in-progress') {
      throw new BadRequestException(APPOINTMENT_START_REQUIRED_MESSAGE);
    }

    // If staff is being updated, verify they belong to the business
    if (updateBookingDto.staffId) {
      const staff: any[] = await this.databaseService.query(
        'SELECT * FROM "Staff" WHERE id = $1',
        [updateBookingDto.staffId],
      );

      if (staff.length === 0 || staff[0].businessId !== booking.businessId) {
        throw new BadRequestException('Staff does not belong to the business');
      }
    }

    const recurrenceFieldsProvided =
      updateBookingDto.isRecurring !== undefined ||
      updateBookingDto.recurrenceInterval !== undefined ||
      updateBookingDto.recurrenceEndDate !== undefined ||
      updateBookingDto.recurrencePattern !== undefined;
    const recurrence = recurrenceFieldsProvided
      ? normalizeRecurrence({
          isRecurring:
            updateBookingDto.isRecurring ?? Boolean(booking.isRecurring),
          recurrenceInterval:
            updateBookingDto.recurrenceInterval ?? booking.recurrenceInterval,
          recurrenceEndDate:
            updateBookingDto.recurrenceEndDate !== undefined
              ? updateBookingDto.recurrenceEndDate
              : booking.recurrenceEndDate,
          recurrencePattern:
            updateBookingDto.recurrencePattern !== undefined
              ? updateBookingDto.recurrencePattern
              : booking.recurrencePattern,
          appointmentDate: updateBookingDto.date ?? booking.date,
        })
      : null;

    try {
      // Build the update query dynamically based on provided fields
      const fields: string[] = [];
      const values: any[] = [];
      let index = 1;

      if (updateBookingDto.date !== undefined) {
        fields.push(`date = $${index++}`);
        values.push(new Date(updateBookingDto.date));
      }

      if (updateBookingDto.status !== undefined) {
        fields.push(`status = $${index++}`);
        values.push(updateBookingDto.status);
      }

      if (updateBookingDto.notes !== undefined) {
        fields.push(`notes = $${index++}`);
        values.push(updateBookingDto.notes);
      }

      if (updateBookingDto.staffId !== undefined) {
        fields.push(`"staffId" = $${index++}`);
        values.push(updateBookingDto.staffId);
      }

      if (recurrence) {
        fields.push(
          `"isRecurring" = $${index++}`,
          `"recurrenceInterval" = $${index++}`,
          `"recurrenceEndDate" = $${index++}`,
          `"recurrencePattern" = $${index++}`,
        );
        values.push(
          recurrence.isRecurring,
          recurrence.recurrenceInterval,
          recurrence.recurrenceEndDate,
          recurrence.recurrencePattern,
        );
      }

      if (fields.length === 0) {
        // If no fields to update, just fetch the booking
        return await this.findOne(id, userId, role);
      }

      values.push(id); // Add id for WHERE clause

      const query = `UPDATE "Booking" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${index} RETURNING *`;
      const updatedBookings: any[] = await this.databaseService.query(
        query,
        values,
      );

      if (updatedBookings.length === 0) {
        throw new NotFoundException(`Booking with ID ${id} not found`);
      }

      const updatedBooking = updatedBookings[0];

      // Get related data
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [updatedBooking.clientId],
      );

      const services: any[] = await this.databaseService.query(
        'SELECT * FROM "Service" WHERE id = $1',
        [updatedBooking.serviceId],
      );

      const businesses: any[] = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [updatedBooking.businessId],
      );

      let staffData = null;
      if (updatedBooking.staffId) {
        const staff: any[] = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [updatedBooking.staffId],
        );
        staffData = staff.length > 0 ? staff[0] : null;
      }

      const responseBooking =
        isAdmin || isClient
          ? updatedBooking
          : this.withoutAppointmentCode(updatedBooking);

      return {
        ...responseBooking,
        client: clients.length > 0 ? clients[0] : null,
        service: services.length > 0 ? services[0] : null,
        business: businesses.length > 0 ? businesses[0] : null,
        staff: staffData,
      };
    } catch (error) {
      // Re-throw the original error if it's already an instance of our expected exceptions
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      // For unexpected errors, log them and throw a more generic error
      console.error('Unexpected error in update:', error);
      throw new Error('Failed to update booking due to an unexpected error');
    }
  }

  async updateStatus(
    id: string,
    userId: string,
    status: string,
    reason?: string,
    role?: string,
  ) {
    // First, get the booking to check permissions
    const bookings: any[] = await this.databaseService.query(
      `SELECT b.*, 
              bus."ownerId" as "businessOwnerId",
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName", s.description as "serviceDescription", 
              s.category as "serviceCategory", s.price as "serviceCurrentPrice",
              s.duration as "serviceDuration", s."imageUrl" as "serviceImageUrl",
              s."onSitePrice" as "serviceCurrentOnSitePrice", s."homeServicePrice" as "serviceCurrentHomeServicePrice",
              st.name as "staffName"
       FROM "Booking" b
       JOIN "Business" bus ON b."businessId" = bus.id
       JOIN "User" u ON b."clientId" = u.id
       JOIN "Service" s ON b."serviceId" = s.id
       LEFT JOIN "Staff" st ON b."staffId" = st.id
       WHERE b.id = $1`,
      [id],
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];

    // Check if user has permission to update status
    const isBusinessOwner = booking.businessOwnerId === userId;
    const isClient = booking.clientId === userId;
    const isStaff = booking.staffId === userId;

    const normalizedRole = role?.toLowerCase();
    const isAdmin =
      normalizedRole === 'admin' || normalizedRole === 'super_admin';

    if (!isAdmin && !isBusinessOwner && !isClient && !isStaff) {
      throw new BadRequestException(
        'Unauthorized to update this booking status',
      );
    }

    if (status === 'in-progress') {
      throw new BadRequestException(APPOINTMENT_START_REQUIRED_MESSAGE);
    }

    if (status === 'completed') {
      return this.markAsCompleted(id, userId, role);
    }

    if (
      booking.paymentChannel === 'flutterwave' &&
      ['cancelled', 'rejected', 'expired'].includes(status)
    ) {
      if (status === 'rejected' && !isAdmin && !isBusinessOwner) {
        throw new BadRequestException(
          'Only the business owner or an admin can reject a booking',
        );
      }
      if (status === 'cancelled' && !isAdmin && !isClient) {
        throw new BadRequestException(
          'Only the client or an admin can cancel a booking',
        );
      }
      const reasonType =
        status === 'rejected'
          ? 'business_decline'
          : status === 'expired'
            ? 'expired'
            : 'client_cancel';
      const refunded = await this.bookingRefundService.cancelGatewayBooking(
        id,
        reasonType,
      );
      if (reason) {
        await this.databaseService.query(
          `INSERT INTO "DeclinedAppointment" ("bookingId", "businessId", "clientId", reason, "refundAmount")
           VALUES ($1, $2, $3, $4, $5)`,
          [
            id,
            refunded.businessId,
            refunded.clientId,
            reason,
            Number(refunded.refundAmount || 0),
          ],
        );
      }
      return this.findOne(id, userId, role);
    }

    // Handle refund if booking is being rejected
    let rejectionRefundAmount = 0;
    let rejectionRefundSucceeded = false;
    if (status === 'rejected' && booking.status !== 'rejected') {
      const servicePrice = getBookingServicePrice(booking);

      // Check if payment was made (held in escrow)
      if (booking.paymentStatus === 'held_in_escrow') {
        // Wallet installments only captured the upfront amount, so a rejected
        // booking must not refund the unpaid service balance.
        const userRefund =
          booking.paymentChannel === 'wallet'
            ? roundMoney(Number(booking.upfrontAmount ?? servicePrice))
            : servicePrice;
        rejectionRefundAmount = userRefund;

        // Credit User (refund from escrow - business was never credited)
        await this.databaseService.query(
          'UPDATE "User" SET "balance" = "balance" + $1 WHERE id = $2',
          [userRefund, booking.clientId],
        );

        rejectionRefundSucceeded = true;
        console.log(
          `Refunded ₦${userRefund} to user from escrow for rejected booking ${booking.id}`,
        );
      }
    }

    // If attempting to complete, check for reports
    if (status === 'completed') {
      const reports = await this.databaseService.query(
        'SELECT * FROM "Report" WHERE "bookingId" = $1 AND status = $2',
        [id, 'pending'],
      );

      if (reports.length > 0) {
        throw new BadRequestException(
          'Cannot complete booking with pending reports. Please resolve reports first.',
        );
      }
    }

    try {
      const isEscrowRejection =
        status === 'rejected' && booking.paymentStatus === 'held_in_escrow';
      const updatedBookings: any[] = await this.databaseService.query(
        `UPDATE "Booking"
         SET status = $1, "updatedAt" = NOW()
         ${
           isEscrowRejection
             ? `,
             "refundProcessed" = $3, "refundAmount" = $4,
             "cancellationFee" = 0, "platformFeeAmount" = 0,
             "businessPaymentAmount" = 0`
             : ''
         }
         WHERE id = $2 RETURNING *`,
        isEscrowRejection
          ? [
              status,
              id,
              rejectionRefundSucceeded,
              rejectionRefundSucceeded ? rejectionRefundAmount : 0,
            ]
          : [status, id],
      );

      if (updatedBookings.length === 0) {
        throw new NotFoundException(`Booking with ID ${id} not found`);
      }

      const updatedBooking = updatedBookings[0];

      // If status is cancelled/rejected and reason is provided, save it
      if ((status === 'cancelled' || status === 'rejected') && reason) {
        await this.databaseService.query(
          `INSERT INTO "DeclinedAppointment" ("bookingId", "businessId", "clientId", "reason")
           VALUES ($1, $2, $3, $4)`,
          [
            updatedBooking.id,
            updatedBooking.businessId,
            updatedBooking.clientId,
            reason,
          ],
        );
      }

      // Get related data
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [updatedBooking.clientId],
      );

      const services: any[] = await this.databaseService.query(
        'SELECT * FROM "Service" WHERE id = $1',
        [updatedBooking.serviceId],
      );

      const businesses: any[] = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [updatedBooking.businessId],
      );

      let staffData = null;
      if (updatedBooking.staffId) {
        const staff: any[] = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [updatedBooking.staffId],
        );
        staffData = staff.length > 0 ? staff[0] : null;
      }

      // Send notifications based on status change
      if (status === 'confirmed' && booking.status !== 'confirmed') {
        // Send acceptance notification to client
        await this.sendAcceptanceNotification(updatedBooking, booking);
      } else if (
        (status === 'cancelled' || status === 'rejected') &&
        booking.status !== status
      ) {
        // Send decline notification to client
        await this.sendDeclineNotification(updatedBooking, booking, reason);
      }

      const responseBooking =
        isAdmin || isClient
          ? updatedBooking
          : this.withoutAppointmentCode(updatedBooking);

      return {
        ...responseBooking,
        client: clients.length > 0 ? clients[0] : null,
        service: services.length > 0 ? services[0] : null,
        business: businesses.length > 0 ? businesses[0] : null,
        staff: staffData,
      };
    } catch (error) {
      // Re-throw the original error if it's already an instance of our expected exceptions
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      // For unexpected errors, log them and throw a more generic error
      console.error('Unexpected error in updateStatus:', error);
      throw new Error(
        'Failed to update booking status due to an unexpected error',
      );
    }
  }

  async acceptBooking(id: string, userId: string) {
    // Fetch booking with business owner join
    const bookings: any[] = await this.databaseService.query(
      `SELECT b.*, 
              bus."ownerId" as "businessOwnerId",
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName", s.description as "serviceDescription", 
              s.category as "serviceCategory", s.price as "serviceCurrentPrice",
              s.duration as "serviceDuration", s."imageUrl" as "serviceImageUrl",
              s."onSitePrice" as "serviceCurrentOnSitePrice", s."homeServicePrice" as "serviceCurrentHomeServicePrice",
              st.name as "staffName"
       FROM "Booking" b
       JOIN "Business" bus ON b."businessId" = bus.id
       JOIN "User" u ON b."clientId" = u.id
       JOIN "Service" s ON b."serviceId" = s.id
       LEFT JOIN "Staff" st ON b."staffId" = st.id
       WHERE b.id = $1`,
      [id],
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];

    // Verify user is business owner
    if (booking.businessOwnerId !== userId) {
      throw new BadRequestException('Unauthorized to accept this booking');
    }

    // Verify booking is pending
    if (booking.status !== 'pending') {
      throw new BadRequestException('Only pending bookings can be accepted');
    }

    try {
      const updatedBookings: any[] = await this.databaseService.query(
        `UPDATE "Booking" SET status = 'confirmed', "vendorAccepted" = true, "vendorAcceptedAt" = NOW(), "updatedAt" = NOW() WHERE id = $1 RETURNING *`,
        [id],
      );

      if (updatedBookings.length === 0) {
        throw new NotFoundException(`Booking with ID ${id} not found`);
      }

      const updatedBooking = updatedBookings[0];

      // Get related data
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [updatedBooking.clientId],
      );

      const services: any[] = await this.databaseService.query(
        'SELECT * FROM "Service" WHERE id = $1',
        [updatedBooking.serviceId],
      );

      const businesses: any[] = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [updatedBooking.businessId],
      );

      let staffData = null;
      if (updatedBooking.staffId) {
        const staff: any[] = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [updatedBooking.staffId],
        );
        staffData = staff.length > 0 ? staff[0] : null;
      }

      // Send acceptance notification to client
      await this.sendAcceptanceNotification(updatedBooking, booking);

      return {
        ...updatedBooking,
        client: clients.length > 0 ? clients[0] : null,
        service: services.length > 0 ? services[0] : null,
        business: businesses.length > 0 ? businesses[0] : null,
        staff: staffData,
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      console.error('Unexpected error in acceptBooking:', error);
      throw new Error('Failed to accept booking due to an unexpected error');
    }
  }

  async declineBooking(
    id: string,
    userId: string,
    reason?: string,
    role?: string,
  ) {
    // Fetch booking with business owner join
    const bookings: any[] = await this.databaseService.query(
      `SELECT b.*, 
              bus."ownerId" as "businessOwnerId",
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName", s.description as "serviceDescription", 
              s.category as "serviceCategory", s.price as "serviceCurrentPrice",
              s.duration as "serviceDuration", s."imageUrl" as "serviceImageUrl",
              s."onSitePrice" as "serviceCurrentOnSitePrice", s."homeServicePrice" as "serviceCurrentHomeServicePrice",
              st.name as "staffName"
       FROM "Booking" b
       JOIN "Business" bus ON b."businessId" = bus.id
       JOIN "User" u ON b."clientId" = u.id
       JOIN "Service" s ON b."serviceId" = s.id
       LEFT JOIN "Staff" st ON b."staffId" = st.id
       WHERE b.id = $1`,
      [id],
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];

    const normalizedRole = role?.toLowerCase();
    const isAdmin =
      normalizedRole === 'admin' || normalizedRole === 'super_admin';
    if (!isAdmin && booking.businessOwnerId !== userId) {
      throw new BadRequestException('Unauthorized to decline this booking');
    }

    // Verify booking is pending
    if (booking.status !== 'pending') {
      throw new BadRequestException('Only pending bookings can be declined');
    }

    if (booking.paymentChannel === 'flutterwave') {
      const refunded = await this.bookingRefundService.cancelGatewayBooking(
        id,
        'business_decline',
      );
      await this.databaseService.query(
        `INSERT INTO "DeclinedAppointment" ("bookingId", "businessId", "clientId", reason, "refundAmount")
         VALUES ($1, $2, $3, $4, $5)`,
        [
          id,
          refunded.businessId,
          refunded.clientId,
          reason || 'Declined by business',
          Number(refunded.refundAmount || 0),
        ],
      );
      return this.findOne(id, userId, role);
    }

    try {
      // Process refund if payment was made (held in escrow)
      let refundAmount = 0;
      let refundSucceeded = false;
      if (booking.paymentStatus === 'held_in_escrow') {
        const servicePrice = getBookingServicePrice(booking);
        // Wallet installments only captured the upfront amount. Refund that
        // captured portion rather than the full service price.
        refundAmount =
          booking.paymentChannel === 'wallet'
            ? roundMoney(Number(booking.upfrontAmount ?? servicePrice))
            : servicePrice;

        // Refund client's wallet with full amount (from escrow)
        try {
          await this.databaseService.query(
            'UPDATE "User" SET "balance" = "balance" + $1 WHERE id = $2',
            [refundAmount, booking.clientId],
          );
          refundSucceeded = true;

          console.log(
            `Refunded ${refundAmount} to client ${booking.clientId} from escrow for declined booking ${id}`,
          );
        } catch (balanceError) {
          const details = balanceError as {
            message?: string;
            code?: string;
            detail?: string;
          };
          console.error('Error refunding user balance from escrow:', {
            message: details.message,
            code: details.code,
            detail: details.detail,
          });

          // Log warning but continue with decline process
          console.warn('User balance refund failed, but booking was declined');
        }
      }

      // Status and refund flags become visible together so the worker cannot
      // charge a cancellation fee for a business-declined booking.
      const updatedBookings: any[] = await this.databaseService.query(
        `UPDATE "Booking"
         SET status = 'rejected', "updatedAt" = NOW(),
             "refundProcessed" = $1, "refundAmount" = $2,
             "cancellationFee" = 0, "platformFeeAmount" = 0,
             "businessPaymentAmount" = 0
         WHERE id = $3 RETURNING *`,
        [
          booking.paymentStatus === 'held_in_escrow' ? refundSucceeded : false,
          booking.paymentStatus === 'held_in_escrow' && refundSucceeded
            ? refundAmount
            : 0,
          id,
        ],
      );

      if (updatedBookings.length === 0) {
        throw new NotFoundException(`Booking with ID ${id} not found`);
      }

      const updatedBooking = updatedBookings[0];

      // Insert into DeclinedAppointment table
      await this.databaseService.query(
        `INSERT INTO "DeclinedAppointment" ("bookingId", "businessId", "clientId", "reason", "refundAmount")
         VALUES ($1, $2, $3, $4, $5)`,
        [
          updatedBooking.id,
          updatedBooking.businessId,
          updatedBooking.clientId,
          reason || 'Declined by business',
          refundAmount,
        ],
      );

      // Get related data
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [updatedBooking.clientId],
      );

      const services: any[] = await this.databaseService.query(
        'SELECT * FROM "Service" WHERE id = $1',
        [updatedBooking.serviceId],
      );

      const businesses: any[] = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [updatedBooking.businessId],
      );

      let staffData = null;
      if (updatedBooking.staffId) {
        const staff: any[] = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [updatedBooking.staffId],
        );
        staffData = staff.length > 0 ? staff[0] : null;
      }

      // Send decline notification to client with refund amount
      await this.sendDeclineNotification(
        updatedBooking,
        booking,
        reason,
        refundAmount,
      );

      return {
        ...updatedBooking,
        client: clients.length > 0 ? clients[0] : null,
        service: services.length > 0 ? services[0] : null,
        business: businesses.length > 0 ? businesses[0] : null,
        staff: staffData,
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      console.error('Unexpected error in declineBooking:', error);
      throw new Error('Failed to decline booking due to an unexpected error');
    }
  }

  async remove(id: string, userId: string, role?: string) {
    // First, get the booking to check permissions
    const bookings: any[] = await this.databaseService.query(
      `SELECT b.*, bus."ownerId" as "businessOwnerId"
       FROM "Booking" b
       JOIN "Business" bus ON b."businessId" = bus.id
       WHERE b.id = $1`,
      [id],
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];

    const normalizedRole = role?.toLowerCase();
    const isAdmin =
      normalizedRole === 'admin' || normalizedRole === 'super_admin';
    if (!isAdmin && booking.businessOwnerId !== userId) {
      throw new BadRequestException('Unauthorized to delete this booking');
    }

    try {
      const deletedBookings: any[] = await this.databaseService.query(
        'DELETE FROM "Booking" WHERE id = $1 RETURNING *',
        [id],
      );

      if (deletedBookings.length === 0) {
        throw new NotFoundException(`Booking with ID ${id} not found`);
      }

      return deletedBookings[0];
    } catch (error) {
      // Re-throw the original error if it's already an instance of our expected exceptions
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      // For unexpected errors, log them and throw a more generic error
      console.error('Unexpected error in remove:', error);
      throw new Error('Failed to remove booking due to an unexpected error');
    }
  }

  async cancelBooking(id: string, userId: string, role?: string) {
    try {
      // First, get the booking to check permissions and details
      const bookings: any[] = await this.databaseService.query(
        `SELECT b.*, 
                bus."ownerId" as "businessOwnerId",
                u.email as "clientEmail", u.name as "clientName",
                s.name as "serviceName", s.price as "serviceCurrentPrice",
                s."onSitePrice" as "serviceCurrentOnSitePrice", s."homeServicePrice" as "serviceCurrentHomeServicePrice",
                bus.name as "businessName", bus."balance" as "businessBalance",
                bus."paidBookingCount" as "businessPaidBookingCount"
         FROM "Booking" b
         JOIN "Business" bus ON b."businessId" = bus.id
         JOIN "User" u ON b."clientId" = u.id
         JOIN "Service" s ON b."serviceId" = s.id
         WHERE b.id = $1`,
        [id],
      );

      if (bookings.length === 0) {
        throw new NotFoundException(`Booking with ID ${id} not found`);
      }

      const booking = bookings[0];

      const normalizedRole = role?.toLowerCase();
      const isAdmin =
        normalizedRole === 'admin' || normalizedRole === 'super_admin';
      if (!isAdmin && booking.clientId !== userId) {
        throw new BadRequestException('Unauthorized to cancel this booking');
      }

      // Check if booking can be cancelled (not already cancelled or completed)
      if (booking.status === 'cancelled' || booking.status === 'completed') {
        throw new BadRequestException('Booking cannot be cancelled');
      }

      // Check cancellation time restriction (e.g., not within 24 hours of appointment)
      const bookingDate = new Date(booking.date);
      const currentDate = new Date();
      const timeDiff = bookingDate.getTime() - currentDate.getTime();
      const hoursDiff = timeDiff / (1000 * 60 * 60);

      if (hoursDiff < 24) {
        throw new BadRequestException(
          'Bookings cannot be cancelled within 24 hours of the appointment',
        );
      }

      if (booking.paymentChannel === 'flutterwave') {
        const refunded = await this.bookingRefundService.cancelGatewayBooking(
          id,
          'client_cancel',
        );
        if (booking.status === 'pending') {
          await this.databaseService.query(
            `INSERT INTO "DeclinedAppointment" ("bookingId", "businessId", "clientId", reason, "refundAmount")
             VALUES ($1, $2, $3, $4, $5)`,
            [
              id,
              refunded.businessId,
              refunded.clientId,
              'Cancelled by client before acceptance',
              Number(refunded.refundAmount || 0),
            ],
          );
        }
        return this.findOne(id, userId, role);
      }

      const servicePrice = getBookingServicePrice(booking);
      const configuredRate =
        await this.platformSettingsService.getCompanyProfitPercentage();
      const platformFeeRate = getEffectivePlatformFeeRate(
        booking.platformFeeRate,
        configuredRate,
      );

      // Cancellations retain the snapshotted platform fee without applying the
      // first-three-bookings payout waiver, including after a business was paid.
      const cancellation = calculateCancellation(servicePrice, platformFeeRate);

      // Process refund based on payment status
      let refundAmount = 0;
      let commission = 0;
      let refundSucceeded = false;

      if (booking.paymentStatus === 'held_in_escrow') {
        if (booking.paymentChannel === 'wallet') {
          // Wallet installments only captured the upfront amount. Refund the
          // paid portion (less the cancellation fee) instead of refunding the
          // full service price the client never paid from their wallet.
          const upfrontAmount = roundMoney(
            Number(booking.upfrontAmount ?? servicePrice),
          );
          const feeWaived = Number(booking.businessPaidBookingCount || 0) < 3;
          commission = feeWaived
            ? 0
            : roundMoney(Math.min(cancellation.cancellationFee, upfrontAmount));
          refundAmount = roundMoney(upfrontAmount - commission);
        } else {
          commission = cancellation.cancellationFee;
          refundAmount = cancellation.refundAmount;
        }

        try {
          await this.databaseService.query(
            'UPDATE "User" SET "balance" = "balance" + $1 WHERE id = $2',
            [refundAmount, booking.clientId],
          );
          refundSucceeded = true;

          console.log(
            `Refunded ${refundAmount} to client, retained ${commission} platform fee for cancelled booking ${id}`,
          );
        } catch (balanceError) {
          const details = balanceError as { message?: string };
          console.error(
            'Error refunding user balance from escrow:',
            details.message,
          );
        }
      } else if (booking.paymentStatus === 'paid_to_business') {
        commission = cancellation.cancellationFee;
        refundAmount = cancellation.refundAmount;

        // Reverse only the amount the business actually received. The platform
        // retains the cancellation fee calculated from the booked rate.
        const businessPaymentToReverse =
          booking.businessPaymentAmount == null
            ? refundAmount
            : Number(booking.businessPaymentAmount);
        await this.databaseService.query(
          'UPDATE "Business" SET "balance" = "balance" - $1 WHERE id = $2',
          [businessPaymentToReverse, booking.businessId],
        );

        // Refund client
        await this.databaseService.query(
          'UPDATE "User" SET "balance" = "balance" + $1 WHERE id = $2',
          [refundAmount, booking.clientId],
        );
        refundSucceeded = true;
      }

      // Update booking status to cancelled. The refund flags are written in
      // the SAME statement: once the row is visible as 'cancelled', the
      // Cloudflare refund job must already see refundProcessed = true.
      const refundProcessed = refundAmount > 0 && refundSucceeded;
      const cancellationFee = ['held_in_escrow', 'paid_to_business'].includes(
        booking.paymentStatus,
      )
        ? commission
        : 0;

      const updatedBookings: any[] = await this.databaseService.query(
        `UPDATE "Booking"
         SET "status" = $1,
             "refundProcessed" = $2,
             "refundAmount" = $3,
             "cancellationFee" = $4,
             "platformFeeAmount" = CASE
               WHEN "paymentStatus" IN ('held_in_escrow', 'paid_to_business') THEN $4
               ELSE "platformFeeAmount"
             END,
             "businessPaymentAmount" = CASE
               WHEN "paymentStatus" = 'held_in_escrow' THEN 0
               ELSE "businessPaymentAmount"
             END,
             "updatedAt" = NOW()
         WHERE id = $5 RETURNING *`,
        [
          'cancelled',
          refundProcessed,
          refundProcessed ? refundAmount : 0,
          cancellationFee,
          id,
        ],
      );

      if (updatedBookings.length === 0) {
        throw new NotFoundException(`Booking with ID ${id} not found`);
      }

      const updatedBooking = updatedBookings[0];

      // If booking was cancelled while pending (client-initiated before vendor acceptance),
      // record it in DeclinedAppointment so it shows in the Declined tab
      if (booking.status === 'pending') {
        await this.databaseService.query(
          `INSERT INTO "DeclinedAppointment" ("bookingId", "businessId", "clientId", "reason")
           VALUES ($1, $2, $3, $4)`,
          [
            updatedBooking.id,
            updatedBooking.businessId,
            updatedBooking.clientId,
            'Cancelled by client before acceptance',
          ],
        );
      }

      // Get related data for response
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [updatedBooking.clientId],
      );

      const services: any[] = await this.databaseService.query(
        'SELECT * FROM "Service" WHERE id = $1',
        [updatedBooking.serviceId],
      );

      const businesses: any[] = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [updatedBooking.businessId],
      );

      let staffData = null;
      if (updatedBooking.staffId) {
        const staff: any[] = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [updatedBooking.staffId],
        );
        staffData = staff.length > 0 ? staff[0] : null;
      }

      const result = {
        ...updatedBooking,
        client: clients.length > 0 ? clients[0] : null,
        service: services.length > 0 ? services[0] : null,
        business: businesses.length > 0 ? businesses[0] : null,
        staff: staffData,
      };

      // Send cancellation notifications
      await this.sendCancellationNotification(
        result,
        booking,
        refundAmount,
        commission,
      );

      return result;
    } catch (error) {
      // Log the actual error for debugging
      console.error('Error in cancelBooking:', error);

      // Re-throw the original error if it's already an instance of our expected exceptions
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      // For unexpected errors, log them and throw a more generic error
      console.error('Unexpected error in cancelBooking:', error);
      throw new Error('Failed to cancel booking due to an unexpected error');
    }
  }

  private async sendCancellationNotification(
    booking: any,
    originalBooking: any,
    refundAmount: number,
    commission: number,
  ) {
    try {
      // Get business owner details
      const owners: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [originalBooking.businessOwnerId],
      );

      if (owners.length > 0) {
        const owner = owners[0];

        // Send email notification to business owner
        const bookingDate = new Date(booking.date);
        const formattedDate = bookingDate.toLocaleDateString();
        const formattedTime = bookingDate.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });

        const bookingDetails = {
          serviceName: originalBooking.serviceName,
          date: formattedDate,
          time: formattedTime,
          clientName: originalBooking.clientName,
          refundAmount: refundAmount.toFixed(2),
          commission: commission.toFixed(2),
        };

        await this.emailService.sendEmail(
          owner.email,
          'Booking Cancelled',
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1>Booking Cancelled</h1>
            <p>Hello ${owner.name},</p>
            <p>A booking has been cancelled by the client:</p>
            <ul>
              <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
              <li><strong>Client:</strong> ${bookingDetails.clientName}</li>
              <li><strong>Date:</strong> ${bookingDetails.date}</li>
              <li><strong>Time:</strong> ${bookingDetails.time}</li>
              <li><strong>Refund Amount:</strong> ₦${bookingDetails.refundAmount}</li>
              <li><strong>Commission Retained:</strong> ₦${bookingDetails.commission}</li>
            </ul>
            <p>The amount has been refunded to the client's dashboard.</p>
            <br>
            <p>Best regards,<br>The Beautcia Team</p>
          </div>
          `,
        );

        // Send push notification to business owner if they have a push token
        if (owner.pushToken) {
          await this.notificationService.sendPushNotificationByToken(
            owner.pushToken,
            'Booking Cancelled',
            `A booking for ${bookingDetails.serviceName} on ${bookingDetails.date} at ${bookingDetails.time} has been cancelled by ${bookingDetails.clientName}`,
          );
        }

        // Send in-app message notification to business owner
        const messageContent = `A booking for ${bookingDetails.serviceName} on ${bookingDetails.date} at ${bookingDetails.time} has been cancelled by ${bookingDetails.clientName}. Refund amount: ₦${bookingDetails.refundAmount}, Commission retained: ₦${bookingDetails.commission}`;

        // Generate UUID for message ID
        let messageId: string;
        try {
          const { v4: uuidv4 } = await import('uuid');
          messageId = uuidv4();
        } catch (uuidError) {
          // Fallback to timestamp-based ID if uuid import fails
          messageId = `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          console.warn(
            'Failed to import uuid, using fallback ID generation:',
            uuidError,
          );
        }

        await this.databaseService.query(
          `INSERT INTO "Message" (id, content, "senderId", "receiverId", "timestamp", "isRead") 
           VALUES ($1, $2, $3, $4, NOW(), $5) 
           RETURNING *`,
          [
            messageId,
            messageContent,
            originalBooking.clientId,
            owner.id,
            false,
          ],
        );
      }
    } catch (error) {
      console.error(
        'Failed to send cancellation notification to business owner:',
        error,
      );
    }
  }

  private async sendBookingNotificationToBusinessOwner(
    booking: any,
    business: any,
    client: any,
  ) {
    try {
      // Get business owner details
      const owners: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [business.ownerId],
      );

      if (owners.length > 0) {
        const owner = owners[0];

        // Send email notification to business owner
        const bookingDate = new Date(booking.date);
        const formattedDate = bookingDate.toLocaleDateString();
        const formattedTime = bookingDate.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });

        const bookingDetails = {
          serviceName: booking.service?.name || 'Service',
          date: formattedDate,
          time: formattedTime,
          clientName: client?.name || 'Client',
        };

        await this.emailService.sendEmail(
          owner.email,
          'New Booking Request',
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1>New Booking Request</h1>
            <p>Hello ${owner.name},</p>
            <p>You have received a new booking request with the following details:</p>
            <ul>
              <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
              <li><strong>Client:</strong> ${bookingDetails.clientName}</li>
              <li><strong>Date:</strong> ${bookingDetails.date}</li>
              <li><strong>Time:</strong> ${bookingDetails.time}</li>
            </ul>
            <p>Please log in to your dashboard to review and confirm this booking.</p>
            <br>
            <p>Best regards,<br>The Beautcia Team</p>
          </div>
          `,
        );

        // Send push notification to business owner if they have a push token
        if (owner.pushToken) {
          await this.notificationService.sendPushNotificationByToken(
            owner.pushToken,
            'New Booking Request',
            `New booking from ${bookingDetails.clientName} for ${bookingDetails.serviceName} on ${bookingDetails.date} at ${bookingDetails.time}`,
          );
        }
      }
    } catch (error) {
      console.error('Failed to send notification to business owner:', error);
    }
  }

  /**
   * Send booking confirmation email to client
   */
  private async sendBookingConfirmationToClient(
    booking: any,
    business: any,
    client: any,
    service: any,
  ) {
    try {
      // Send email notification to client
      const bookingDate = new Date(booking.date);
      const formattedDate = bookingDate.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      const formattedTime = bookingDate.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      // Generate receipt number
      const receiptNumber = `BTA-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}${String(new Date().getDate()).padStart(2, '0')}-${String(booking.id).slice(-5)}`;

      // Determine service type from notes
      let serviceType = 'At Business Location';
      if (booking.notes) {
        if (
          booking.notes.toLowerCase().includes('location preference: home') ||
          booking.notes.toLowerCase().includes('home service')
        ) {
          serviceType = 'Home Service';
        } else if (
          booking.notes.toLowerCase().includes('location preference: office') ||
          booking.notes.toLowerCase().includes('location preference: onsite') ||
          booking.notes.toLowerCase().includes('on-site service')
        ) {
          serviceType = 'On-Site Service';
        }
      }

      // Determine payment status text and color
      let paymentStatusText = 'Pending';
      let paymentStatusColor = '#F59E0B';
      if (booking.paymentStatus === 'held_in_escrow') {
        paymentStatusText = 'Paid';
        paymentStatusColor = '#10B981';
      } else if (booking.paymentStatus === 'paid') {
        paymentStatusText = 'Paid';
        paymentStatusColor = '#10B981';
      }

      // Get service price - match the logic used during booking creation
      let servicePrice = service?.price || 0;

      // Check location preference in notes to determine correct price
      if (booking.notes) {
        const notes = booking.notes.toLowerCase();
        if (
          (notes.includes('location preference: home') ||
            notes.includes('home service')) &&
          service?.homeServicePrice
        ) {
          servicePrice = service.homeServicePrice;
        } else if (
          (notes.includes('location preference: office') ||
            notes.includes('location preference: onsite') ||
            notes.includes('on-site service')) &&
          service?.onSitePrice
        ) {
          servicePrice = service.onSitePrice;
        }
      }

      // Fallback to booking.servicePrice if available
      if (servicePrice === 0 && booking.servicePrice) {
        servicePrice = booking.servicePrice;
      }

      const formattedPrice = `₦${servicePrice.toLocaleString()}`;

      // Get location from business
      const businessLocation =
        business.location || business.address || 'Location TBD';

      await this.emailService.sendEmail(
        client.email,
        `Booking Receipt - ${receiptNumber}`,
        `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #FAFAFA;">
          <table role="presentation" style="width: 100%; border-collapse: collapse; background-color: #FAFAFA;">
            <tr>
              <td align="center" style="padding: 40px 20px;">
                <table role="presentation" style="max-width: 600px; width: 100%; border-collapse: collapse; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.05);">
                  
                  <!-- Header Section -->
                  <tr>
                    <td style="background: linear-gradient(135deg, #8B5E3C 0%, #A67C52 100%); padding: 40px 30px; text-align: center;">
                      <h1 style="color: #FFFFFF; font-size: 32px; margin: 10px 0 5px 0; letter-spacing: 3px; font-weight: 700;">BEAUTCIA</h1>
                      <p style="color: #FFFFFF; font-size: 13px; margin: 0 0 20px 0; opacity: 0.95; letter-spacing: 1px;">Book. Pay. Glow.</p>
                      <h2 style="color: #FFFFFF; font-size: 26px; margin: 0 0 8px 0; font-weight: 700;">RECEIPT</h2>
                      <p style="color: #FFFFFF; font-size: 14px; margin: 0; opacity: 0.9;">Thank you for choosing Beautcia</p>
                    </td>
                  </tr>
                  
                  <!-- Receipt Info Card -->
                  <tr>
                    <td style="padding: 25px 30px; background-color: #FDF5EB; border-bottom: 1px solid #E8D5C0;">
                      <table role="presentation" style="width: 100%;">
                        <tr>
                          <td style="width: 50%; text-align: left;">
                            <p style="color: #888; font-size: 11px; margin: 0 0 5px 0; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Receipt No.</p>
                            <p style="color: #1A1A1A; font-size: 16px; font-weight: 700; margin: 0; font-family: 'Courier New', monospace;">${receiptNumber}</p>
                          </td>
                          <td style="width: 50%; text-align: right;">
                            <p style="color: #888; font-size: 11px; margin: 0 0 5px 0; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Date & Time</p>
                            <p style="color: #1A1A1A; font-size: 14px; font-weight: 600; margin: 0;">${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  
                  <!-- Greeting -->
                  <tr>
                    <td style="padding: 30px 30px 20px 30px;">
                      <p style="color: #1A1A1A; font-size: 16px; margin: 0 0 8px 0;">Hello <strong>${client.name}</strong>,</p>
                      <p style="color: #666; font-size: 14px; line-height: 1.6; margin: 0;">Your booking request has been successfully submitted! Below are your booking and payment details:</p>
                    </td>
                  </tr>
                  
                  <!-- Billed To & Service Provider -->
                  <tr>
                    <td style="padding: 0 30px 25px 30px;">
                      <table role="presentation" style="width: 100%;">
                        <tr>
                          <td style="width: 50%; padding-right: 10px;">
                            <div style="background-color: #F8F8F8; padding: 18px; border-radius: 10px;">
                              <p style="color: #888; font-size: 11px; margin: 0 0 10px 0; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Billed To</p>
                              <p style="color: #1A1A1A; font-size: 15px; font-weight: 700; margin: 0 0 5px 0;">${client.name}</p>
                              <p style="color: #666; font-size: 12px; margin: 0 0 3px 0;">Client</p>
                              <p style="color: #888; font-size: 12px; margin: 0; word-break: break-all;">${client.email}</p>
                            </div>
                          </td>
                          <td style="width: 50%; padding-left: 10px;">
                            <div style="background-color: #F8F8F8; padding: 18px; border-radius: 10px;">
                              <p style="color: #888; font-size: 11px; margin: 0 0 10px 0; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Service Provider</p>
                              <p style="color: #1A1A1A; font-size: 15px; font-weight: 700; margin: 0 0 5px 0;">${business.name}</p>
                              <p style="color: #666; font-size: 12px; margin: 0 0 3px 0;">Beauty Professional</p>
                              <p style="color: #888; font-size: 12px; margin: 0;">${businessLocation}</p>
                            </div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  
                  <!-- Service & Appointment Details -->
                  <tr>
                    <td style="padding: 0 30px 25px 30px;">
                      <div style="border: 1px solid #E8E8E8; border-radius: 10px; overflow: hidden;">
                        <div style="background-color: #8B5E3C; padding: 12px 18px;">
                          <p style="color: #FFFFFF; font-size: 13px; margin: 0; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">Service & Appointment Details</p>
                        </div>
                        <table role="presentation" style="width: 100%; background-color: #FFFFFF;">
                          <tr>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #666; font-size: 13px; width: 45%;">Service</td>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #1A1A1A; font-size: 13px; font-weight: 600;">${service?.name || booking.service?.name || 'Service'}</td>
                          </tr>
                          <tr>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #666; font-size: 13px;">Service Type</td>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #1A1A1A; font-size: 13px; font-weight: 600;">${serviceType}</td>
                          </tr>
                          <tr>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #666; font-size: 13px;">Appointment Date</td>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #1A1A1A; font-size: 13px; font-weight: 600;">${formattedDate}</td>
                          </tr>
                          <tr>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #666; font-size: 13px;">Appointment Time</td>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #1A1A1A; font-size: 13px; font-weight: 600;">${formattedTime}</td>
                          </tr>
                          <tr>
                            <td style="padding: 14px 18px; color: #666; font-size: 13px;">Location</td>
                            <td style="padding: 14px 18px; color: #1A1A1A; font-size: 13px; font-weight: 600;">${businessLocation}</td>
                          </tr>
                        </table>
                      </div>
                    </td>
                  </tr>
                  
                  <!-- Payment Summary -->
                  <tr>
                    <td style="padding: 0 30px 25px 30px;">
                      <div style="border: 1px solid #E8E8E8; border-radius: 10px; overflow: hidden;">
                        <div style="background-color: #1A1A1A; padding: 12px 18px;">
                          <p style="color: #FFFFFF; font-size: 13px; margin: 0; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">Payment Summary</p>
                        </div>
                        <table role="presentation" style="width: 100%; background-color: #FFFFFF;">
                          <tr>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #666; font-size: 14px;">Service Amount</td>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #1A1A1A; font-size: 14px; font-weight: 600; text-align: right;">${formattedPrice}</td>
                          </tr>
                          <tr>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #666; font-size: 14px;">Booking Fee</td>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #1A1A1A; font-size: 14px; font-weight: 600; text-align: right;">₦0.00</td>
                          </tr>
                          <tr>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #666; font-size: 14px;">Discount</td>
                            <td style="padding: 14px 18px; border-bottom: 1px solid #F0F0F0; color: #1A1A1A; font-size: 14px; font-weight: 600; text-align: right;">₦0.00</td>
                          </tr>
                          <tr style="background-color: #FDF5EB;">
                            <td style="padding: 18px; color: #8B5E3C; font-size: 16px; font-weight: 700;">Total Paid</td>
                            <td style="padding: 18px; color: #8B5E3C; font-size: 20px; font-weight: 700; text-align: right;">${formattedPrice}</td>
                          </tr>
                        </table>
                      </div>
                    </td>
                  </tr>
                  
                  <!-- Payment Information -->
                  <tr>
                    <td style="padding: 0 30px 25px 30px;">
                      <div style="background-color: #F8F8F8; padding: 18px; border-radius: 10px; border-left: 4px solid #8B5E3C;">
                        <table role="presentation" style="width: 100%;">
                          <tr>
                            <td style="padding: 6px 0; color: #666; font-size: 13px; width: 45%;">Payment Method</td>
                            <td style="padding: 6px 0; color: #1A1A1A; font-size: 13px; font-weight: 600; text-align: right;">${booking.paymentMethod === 'balance' ? 'Wallet Payment' : booking.paymentMethod === 'flutterwave' ? 'Card Payment' : 'Pending'}</td>
                          </tr>
                          <tr>
                            <td style="padding: 6px 0; color: #666; font-size: 13px;">Payment Status</td>
                            <td style="padding: 6px 0; text-align: right;">
                              <span style="background-color: ${paymentStatusColor}; color: #FFFFFF; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 700;">${paymentStatusText}</span>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding: 6px 0; color: #666; font-size: 13px;">Transaction ID</td>
                            <td style="padding: 6px 0; color: #1A1A1A; font-size: 13px; font-weight: 600; text-align: right; font-family: 'Courier New', monospace;">${booking.transactionId || 'Pending'}</td>
                          </tr>
                          <tr>
                            <td style="padding: 6px 0; color: #666; font-size: 13px;">Payment Date</td>
                            <td style="padding: 6px 0; color: #1A1A1A; font-size: 13px; font-weight: 600; text-align: right;">${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</td>
                          </tr>
                        </table>
                      </div>
                    </td>
                  </tr>
                  
                  <!-- Booking Status -->
                  <tr>
                    <td style="padding: 0 30px 25px 30px; text-align: center;">
                      <div style="background-color: #FDF5EB; border: 2px solid #8B5E3C; border-radius: 10px; padding: 18px; display: inline-block;">
                        <p style="color: #8B5E3C; font-size: 28px; margin: 0 0 8px 0;">⏳</p>
                        <p style="color: #8B5E3C; font-size: 16px; font-weight: 700; margin: 0;">Pending Confirmation</p>
                        <p style="color: #666; font-size: 13px; margin: 8px 0 0 0;">The business will review and confirm your appointment shortly</p>
                      </div>
                    </td>
                  </tr>
                  
                  <!-- Thank You Section -->
                  <tr>
                    <td style="padding: 30px; text-align: center; background-color: #FFFFFF; border-top: 1px solid #F0F0F0;">
                      <div style="background: linear-gradient(135deg, #FDF5EB 0%, #F5E6D3 100%); border-radius: 12px; padding: 25px; margin-bottom: 20px;">
                        <p style="font-size: 40px; margin: 0 0 12px 0;">❤️</p>
                        <p style="color: #1A1A1A; font-size: 18px; font-weight: 700; margin: 0 0 8px 0;">Thank you for using Beautcia!</p>
                        <p style="color: #666; font-size: 14px; margin: 0;">We look forward to serving you again.</p>
                      </div>
                      
                      <p style="color: #888; font-size: 12px; line-height: 1.6; margin: 20px 0 0 0;">
                        This is an electronically generated receipt and does not require a signature.<br/>
                        For support, contact us at <a href="mailto:support@beautcia.com" style="color: #8B5E3C; text-decoration: none; font-weight: 600;">support@beautcia.com</a>
                      </p>
                      
                      <div style="margin-top: 20px; padding-top: 20px; border-top: 2px solid #F0F0F0;">
                        <p style="color: #8B5E3C; font-size: 15px; font-weight: 700; margin: 0 0 15px 0;">Team Beautcia</p>
                        
                        <!-- Contact Information -->
                        <p style="color: #666; font-size: 13px; margin: 0 0 10px 0; line-height: 1.8;">
                          <strong>Socials:</strong> Instagram, TikTok → @beautcia.app<br/>
                          <strong>Email:</strong> <a href="mailto:support@beautcia.com" style="color: #8B5E3C; text-decoration: none;">support@beautcia.com</a><br/>
                          <strong>Website:</strong> <a href="https://www.beautcia.com" style="color: #8B5E3C; text-decoration: none;">www.beautcia.com</a>
                        </p>
                      </div>
                    </td>
                  </tr>
                  
                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
        `,
      );

      console.log(
        `Booking confirmation email sent to ${client.email} for booking ${booking.id}`,
      );
    } catch (error) {
      console.error('Failed to send booking confirmation to client:', error);
      // Don't throw - email failure shouldn't break booking flow
    }
  }

  async markAsCompleted(id: string, userId: string, role?: string) {
    const bookings: any[] = await this.databaseService.query(
      `SELECT b.*, bus."ownerId" AS "businessOwnerId",
              c.status AS "checkoutStatus"
       FROM "Booking" b
       JOIN "Business" bus ON b."businessId" = bus.id
       LEFT JOIN "BookingCheckout" c ON c.id = b."checkoutId"
       WHERE b.id = $1`,
      [id],
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];
    const normalizedRole = role?.toLowerCase();
    const isAdmin =
      normalizedRole === 'admin' || normalizedRole === 'super_admin';
    if (!isAdmin && booking.businessOwnerId !== userId) {
      throw new BadRequestException(
        'Unauthorized to mark this booking as completed',
      );
    }
    if (!['confirmed', 'in-progress'].includes(booking.status)) {
      throw new BadRequestException(
        'Booking must be confirmed or in-progress before marking as completed',
      );
    }
    if (booking.paymentStatus !== 'held_in_escrow') {
      throw new BadRequestException(
        'Booking payment must be verified and held in escrow before completion',
      );
    }
    if (
      booking.paymentChannel === 'flutterwave' &&
      !['paid', 'partially_refunded'].includes(booking.checkoutStatus)
    ) {
      throw new BadRequestException('Gateway checkout has not been verified');
    }

    const bookingDate = new Date(booking.date);
    const allowedCompletionTime = bookingDate.getTime() + 2 * 60 * 60 * 1000;
    if (!booking.appointmentStartedAt && Date.now() < allowedCompletionTime) {
      throw new BadRequestException(
        'Booking cannot be completed until 2 hours after the appointment time',
      );
    }

    const reports = await this.databaseService.query(
      'SELECT id FROM "Report" WHERE "bookingId" = $1 AND status = $2 LIMIT 1',
      [id, 'pending'],
    );
    if (reports.length > 0) {
      throw new BadRequestException(
        'Cannot complete booking with pending reports. Please resolve reports first.',
      );
    }

    const nextPaymentStatus = booking.requiresDirectPayment
      ? 'installment_balance_pending'
      : 'held_in_escrow';
    const updated = await this.databaseService.query(
      `UPDATE "Booking"
       SET status = 'completed', "paymentStatus" = $2,
           "businessPaymentAmount" = 0, "updatedAt" = NOW()
       WHERE id = $1 AND status IN ('confirmed', 'in-progress')
         AND "paymentStatus" = 'held_in_escrow'
         AND ("paymentChannel" <> 'flutterwave' OR "checkoutId" IN (
           SELECT id FROM "BookingCheckout"
           WHERE status IN ('paid', 'partially_refunded')
         ))
       RETURNING *`,
      [id, nextPaymentStatus],
    );
    if (updated.length === 0) {
      throw new BadRequestException(
        'Booking state changed; refresh and try again',
      );
    }

    const result = await this.findOne(id, userId, role);
    await this.sendCompletionNotification(result, booking);
    if (booking.requiresDirectPayment) {
      const balance = Number(booking.outstandingAmount || 0).toFixed(2);
      await Promise.allSettled([
        this.notificationService.sendPushNotificationToUser(
          booking.businessOwnerId,
          'Direct balance due',
          `Your platform-held upfront will be credited automatically after the dispute window. Record the ₦${balance} direct balance you collected from the client to complete this booking's payment record.`,
        ),
        this.notificationService.sendEmailToUser(
          booking.businessOwnerId,
          'Direct balance due',
          `The platform-held upfront for this completed booking will be credited to your wallet automatically after the 30-minute dispute window. Record the ₦${balance} direct balance you collected from the client to complete the payment record.`,
        ),
      ]);
    }
    return result;
  }

  private async sendAcceptanceNotification(booking: any, originalBooking: any) {
    try {
      // Get client details
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [originalBooking.clientId],
      );

      if (clients.length > 0) {
        const client = clients[0];

        // Send email notification to client
        const bookingDate = new Date(booking.date);
        const formattedDate = bookingDate.toLocaleDateString();
        const formattedTime = bookingDate.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });

        const bookingDetails = {
          serviceName: originalBooking.serviceName,
          date: formattedDate,
          time: formattedTime,
          businessName: originalBooking.businessName,
        };

        await this.emailService.sendEmail(
          client.email,
          'Booking Accepted',
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1>Booking Accepted</h1>
            <p>Hello ${client.name},</p>
            <p>Your booking has been accepted by the business:</p>
            <ul>
              <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
              <li><strong>Business:</strong> ${bookingDetails.businessName}</li>
              <li><strong>Date:</strong> ${bookingDetails.date}</li>
              <li><strong>Time:</strong> ${bookingDetails.time}</li>
            </ul>
            <p>We look forward to seeing you!</p>
            <br>
            <p>Best regards,<br>The Beautcia Team</p>
          </div>
          `,
        );

        // Send push notification to client if they have a push token
        if (client.pushToken) {
          await this.notificationService.sendPushNotificationByToken(
            client.pushToken,
            'Booking Accepted',
            `Your booking for ${bookingDetails.serviceName} on ${bookingDetails.date} at ${bookingDetails.time} has been accepted by ${bookingDetails.businessName}`,
          );
        }
      }
    } catch (error) {
      console.error('Failed to send acceptance notification to client:', error);
    }
  }

  private async sendDeclineNotification(
    booking: any,
    originalBooking: any,
    reason?: string,
    refundAmount?: number,
  ) {
    try {
      // Get client details
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [originalBooking.clientId],
      );

      if (clients.length > 0) {
        const client = clients[0];

        // Calculate service price based on location preference
        let servicePrice = originalBooking.servicePrice;
        if (
          originalBooking.notes &&
          originalBooking.notes.includes('home service') &&
          originalBooking.serviceHomeServicePrice
        ) {
          servicePrice = originalBooking.serviceHomeServicePrice;
        } else if (
          originalBooking.notes &&
          originalBooking.notes.includes('on-site service') &&
          originalBooking.serviceOnSitePrice
        ) {
          servicePrice = originalBooking.serviceOnSitePrice;
        } else if (
          originalBooking.notes &&
          originalBooking.notes.includes('home') &&
          originalBooking.serviceHomeServicePrice
        ) {
          servicePrice = originalBooking.serviceHomeServicePrice;
        }

        // Send email notification to client
        const bookingDate = new Date(booking.date);
        const formattedDate = bookingDate.toLocaleDateString();
        const formattedTime = bookingDate.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });

        const bookingDetails = {
          serviceName: originalBooking.serviceName,
          date: formattedDate,
          time: formattedTime,
          businessName: originalBooking.businessName,
          refundAmount: refundAmount
            ? refundAmount.toFixed(2)
            : servicePrice.toFixed(2),
        };

        await this.emailService.sendEmail(
          client.email,
          'Booking Declined',
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1>Booking Declined</h1>
            <p>Hello ${client.name},</p>
            <p>Your booking has been declined by the business:</p>
            <ul>
              <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
              <li><strong>Business:</strong> ${bookingDetails.businessName}</li>
              <li><strong>Date:</strong> ${bookingDetails.date}</li>
              <li><strong>Time:</strong> ${bookingDetails.time}</li>
              ${reason ? `<li><strong>Reason:</strong> ${reason}</li>` : ''}
              <li><strong>Refund Amount:</strong> ₦${bookingDetails.refundAmount}</li>
            </ul>
            <p>The refund will be returned to the original payment method. Gateway refunds are not credited to your wallet.</p>
            <br>
            <p>Best regards,<br>The Beautcia Team</p>
          </div>
          `,
        );

        // Send push notification to client if they have a push token
        if (client.pushToken) {
          await this.notificationService.sendPushNotificationByToken(
            client.pushToken,
            'Booking Declined',
            `Your booking for ${bookingDetails.serviceName} on ${bookingDetails.date} at ${bookingDetails.time} has been declined by ${bookingDetails.businessName}${reason ? ` with reason: ${reason}` : ''}. Refund amount: ₦${bookingDetails.refundAmount}.`,
          );
        }
      }
    } catch (error) {
      console.error('Failed to send decline notification to client:', error);
    }
  }

  async receivePayment(id: string, userId: string, role?: string) {
    const booking = await this.findOne(id, userId, role);
    if (booking.requiresDirectPayment) {
      throw new BadRequestException(
        'Use the direct-payment endpoint to record the exact remaining balance',
      );
    }
    return this.bookingSettlementService.settleFullPayment(
      id,
      { userId, role },
      'paid',
    );
  }

  private async sendPaymentReceivedNotification(
    booking: any,
    originalBooking: any,
    businessPayment: number,
    commission: number,
  ) {
    try {
      // Get client details
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [originalBooking.clientId],
      );

      if (clients.length > 0) {
        const client = clients[0];

        // Send email notification to client
        const bookingDate = new Date(booking.date);
        const formattedDate = bookingDate.toLocaleDateString();
        const formattedTime = bookingDate.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });

        const bookingDetails = {
          serviceName: originalBooking.serviceName,
          date: formattedDate,
          time: formattedTime,
          businessName: originalBooking.businessName,
          businessPayment: businessPayment.toFixed(2),
          commission: commission.toFixed(2),
        };

        await this.emailService.sendEmail(
          client.email,
          'Payment Received',
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1>Payment Received</h1>
            <p>Hello ${client.name},</p>
            <p>Your payment has been received for the following service:</p>
            <ul>
              <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
              <li><strong>Business:</strong> ${bookingDetails.businessName}</li>
              <li><strong>Date:</strong> ${bookingDetails.date}</li>
              <li><strong>Time:</strong> ${bookingDetails.time}</li>
            </ul>
            <p>The business owner has received ₦${bookingDetails.businessPayment} for this service.</p>
            <p>Platform commission: ₦${bookingDetails.commission}</p>
            <br>
            <p>Best regards,<br>The Beautcia Team</p>
          </div>
          `,
        );

        // Send push notification to client if they have a push token
        if (client.pushToken) {
          await this.notificationService.sendPushNotificationByToken(
            client.pushToken,
            'Payment Received',
            `Your payment for ${bookingDetails.serviceName} on ${bookingDetails.date} at ${bookingDetails.time} has been received by ${bookingDetails.businessName}.`,
          );
        }
      }
    } catch (error) {
      console.error(
        'Failed to send payment received notification to client:',
        error,
      );
    }
  }

  private async sendCompletionNotification(booking: any, originalBooking: any) {
    try {
      // Get client details
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [originalBooking.clientId],
      );

      if (clients.length > 0) {
        const client = clients[0];

        // Send email notification to client
        const bookingDate = new Date(booking.date);
        const formattedDate = bookingDate.toLocaleDateString();
        const formattedTime = bookingDate.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });

        const directDue = Number(booking.outstandingAmount || 0);
        const bookingDetails = {
          serviceName: originalBooking.serviceName,
          date: formattedDate,
          time: formattedTime,
          businessName: originalBooking.businessName,
        };
        const paymentMessage = booking.requiresDirectPayment
          ? `<p>Your upfront payment was ₦${Number(booking.upfrontAmount || 0).toFixed(2)}. The remaining ₦${directDue.toFixed(2)} is due directly to the business.</p>`
          : '<p>Your full payment remains held in escrow until the dispute window expires.</p>';

        await this.emailService.sendEmail(
          client.email,
          'Service Completed',
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1>Service Completed</h1>
            <p>Hello ${client.name},</p>
            <p>Your service has been completed:</p>
            <ul>
              <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
              <li><strong>Business:</strong> ${bookingDetails.businessName}</li>
              <li><strong>Date:</strong> ${bookingDetails.date}</li>
              <li><strong>Time:</strong> ${bookingDetails.time}</li>
            </ul>
            ${paymentMessage}
            <br>
            <p>Best regards,<br>The Beautcia Team</p>
          </div>
          `,
        );

        // Send push notification to client if they have a push token
        if (client.pushToken) {
          await this.notificationService.sendPushNotificationByToken(
            client.pushToken,
            'Service Completed',
            `Your service for ${bookingDetails.serviceName} on ${bookingDetails.date} at ${bookingDetails.time} has been completed`,
          );
        }
      }
    } catch (error) {
      console.error('Failed to send completion notification to client:', error);
    }
  }

  async rescheduleBooking(
    bookingId: string,
    userId: string,
    newDate: string,
    reason?: string,
  ) {
    try {
      // Fetch booking with business owner info
      const bookings: any[] = await this.databaseService.query(
        `SELECT b.*, bus."ownerId" as "businessOwnerId"
         FROM "Booking" b
         JOIN "Business" bus ON b."businessId" = bus.id
         WHERE b.id = $1`,
        [bookingId],
      );

      if (bookings.length === 0) {
        throw new NotFoundException('Booking not found');
      }

      const booking = bookings[0];

      // Check if user is either the client or business owner
      const isClient = booking.clientId === userId;
      const isBusinessOwner = booking.businessOwnerId === userId;

      if (!isClient && !isBusinessOwner) {
        throw new BadRequestException(
          'Unauthorized to reschedule this booking',
        );
      }

      // Verify booking status is pending or confirmed
      if (booking.status !== 'pending' && booking.status !== 'confirmed') {
        throw new BadRequestException(
          'Can only reschedule pending or confirmed appointments',
        );
      }

      // Calculate hours until appointment
      const now = new Date();
      const appointmentDate = new Date(booking.date);
      const hoursUntilAppointment =
        (appointmentDate.getTime() - now.getTime()) / (1000 * 60 * 60);

      // Enforce time window: 24-72 hours before appointment
      if (hoursUntilAppointment < 24) {
        throw new BadRequestException(
          'Cannot reschedule within 24 hours of appointment',
        );
      }

      if (hoursUntilAppointment > 72) {
        throw new BadRequestException(
          'Rescheduling is only available 72 hours before appointment',
        );
      }

      // Verify new date is in the future
      const newAppointmentDate = new Date(newDate);
      if (newAppointmentDate.getTime() <= now.getTime()) {
        throw new BadRequestException(
          'New appointment date must be in the future',
        );
      }

      // Store original date if not already set (first reschedule)
      const rescheduledFrom = booking.rescheduledFrom || booking.date;

      // Update booking with new date and reschedule info
      const updateQuery = `
        UPDATE "Booking"
        SET 
          date = $1,
          "rescheduledFrom" = $2,
          "isRescheduled" = true,
          "rescheduleCount" = COALESCE("rescheduleCount", 0) + 1,
          "lastRescheduledAt" = NOW(),
          "updatedAt" = NOW()
        WHERE id = $3
        RETURNING *
      `;

      const updatedBookings: any[] = await this.databaseService.query(
        updateQuery,
        [newDate, rescheduledFrom, bookingId],
      );

      const updatedBooking = updatedBookings[0];

      // Fetch client and business owner details for email notifications
      const clients: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [booking.clientId],
      );

      const businesses: any[] = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [booking.businessId],
      );

      const businessOwners: any[] = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [booking.businessOwnerId],
      );

      const services: any[] = await this.databaseService.query(
        'SELECT * FROM "Service" WHERE id = $1',
        [booking.serviceId],
      );

      // Prepare email details
      const oldDate = new Date(rescheduledFrom).toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const newDateFormatted = newAppointmentDate.toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const bookingDetails = {
        serviceName: services.length > 0 ? services[0].name : 'Unknown Service',
        businessName:
          businesses.length > 0 ? businesses[0].name : 'Unknown Business',
        oldDate,
        newDate: newDateFormatted,
        reason,
      };

      // Send email to client
      if (clients.length > 0) {
        try {
          await this.emailService.sendRescheduleNotification(
            clients[0].email,
            clients[0].name,
            bookingDetails,
          );
        } catch (error) {
          console.error('Failed to send reschedule email to client:', error);
        }
      }

      // Send email to business owner
      if (businessOwners.length > 0) {
        try {
          await this.emailService.sendRescheduleNotification(
            businessOwners[0].email,
            businessOwners[0].name,
            bookingDetails,
          );
        } catch (error) {
          console.error(
            'Failed to send reschedule email to business owner:',
            error,
          );
        }
      }

      // Return updated booking with related data
      return {
        ...updatedBooking,
        client: clients.length > 0 ? clients[0] : null,
        service: services.length > 0 ? services[0] : null,
        business: businesses.length > 0 ? businesses[0] : null,
      };
    } catch (error) {
      console.error('Error rescheduling booking:', error);
      throw error;
    }
  }

  // Generate 6-digit appointment code
  private generateAppointmentCode(): string {
    const chars = '0123456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  // Send the code to the client and start instructions to the vendor
  private async sendAppointmentCodeNotifications(booking: any) {
    const code = booking.appointmentCode;
    const appointmentDate = new Date(booking.date).toLocaleString();

    try {
      // Get the business owner's userId (not businessId) for push notification
      const businessResult = await this.databaseService.query(
        'SELECT "ownerId" FROM "Business" WHERE id = $1',
        [booking.businessId],
      );
      const vendorUserId = businessResult[0]?.ownerId;

      // Notify vendor without revealing the client's booking code
      if (vendorUserId) {
        await this.notificationService.sendPushNotificationToUser(
          vendorUserId,
          'Appointment Code Required',
          `Ask the client for their 6-digit appointment code for ${appointmentDate}. The appointment cannot start until you enter it in the app.`,
        );
      }

      // Notify client
      await this.notificationService.sendPushNotificationToUser(
        booking.clientId,
        'Appointment Confirmed',
        `Your appointment is confirmed. Code: ${code}. Share this with your service provider.`,
      );

      console.log(
        'Appointment code notifications sent for booking:',
        booking.id,
      );
    } catch (error) {
      console.error('Failed to send appointment code notifications:', error);
    }
  }

  // Verify appointment code and start appointment
  async verifyAppointmentCode(
    bookingId: string,
    code: string,
    userId: string,
    lat?: number,
    lng?: number,
    address?: string,
    city?: string,
    state?: string,
    country?: string,
    postalCode?: string,
    accuracy?: number,
  ) {
    const normalizedCode = typeof code === 'string' ? code.trim() : '';
    if (!/^\d{6}$/.test(normalizedCode)) {
      throw new BadRequestException('Appointment code must be 6 digits');
    }

    const bookings = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId],
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Verify user is the business owner by checking if they own this business
    const businesses = await this.databaseService.query(
      'SELECT "ownerId" FROM "Business" WHERE id = $1',
      [booking.businessId],
    );

    if (businesses.length === 0 || businesses[0].ownerId !== userId) {
      throw new ForbiddenException('Only the business can verify this code');
    }

    if (
      booking.codeVerifiedAt ||
      booking.appointmentStartedAt ||
      booking.status === 'in-progress'
    ) {
      throw new ConflictException('Appointment has already been started');
    }

    if (booking.status !== 'confirmed') {
      throw new BadRequestException(
        'Only confirmed appointments can be started',
      );
    }

    if (booking.paymentStatus !== 'held_in_escrow') {
      throw new BadRequestException(
        'Appointment payment must be verified before starting',
      );
    }

    if (booking.appointmentCode !== normalizedCode) {
      throw new BadRequestException('Invalid appointment code');
    }

    // Check if appointment time is reasonable (can verify up to 1 hour before)
    const appointmentDate = new Date(booking.date);
    const now = new Date();
    const hoursUntilAppointment =
      (appointmentDate.getTime() - now.getTime()) / (1000 * 60 * 60);

    if (hoursUntilAppointment > 1) {
      throw new BadRequestException('Too early to start this appointment');
    }

    // The conditional update makes verification atomic and prevents a
    // concurrent request from starting the same appointment twice.
    const startedBookings: any[] = await this.databaseService.query(
      `UPDATE "Booking"
       SET "codeVerifiedAt" = NOW(),
           "appointmentStartedAt" = NOW(),
           "status" = 'in-progress',
           "vendorStartLat" = COALESCE($2, "vendorStartLat"),
           "vendorStartLng" = COALESCE($3, "vendorStartLng"),
           "vendorStartAddress" = COALESCE($4, "vendorStartAddress"),
           "vendorStartCity" = COALESCE($5, "vendorStartCity"),
           "vendorStartState" = COALESCE($6, "vendorStartState"),
           "vendorStartCountry" = COALESCE($7, "vendorStartCountry"),
           "vendorStartPostalCode" = COALESCE($8, "vendorStartPostalCode"),
           "vendorStartAccuracy" = COALESCE($9, "vendorStartAccuracy"),
           "updatedAt" = NOW()
       WHERE id = $1
         AND status = 'confirmed'
         AND "paymentStatus" = 'held_in_escrow'
         AND "appointmentCode" = $10
         AND "codeVerifiedAt" IS NULL
         AND "appointmentStartedAt" IS NULL
         AND date <= NOW() + INTERVAL '1 hour'
         AND "businessId" = $11
         AND EXISTS (
           SELECT 1 FROM "Business"
           WHERE id = $11 AND "ownerId" = $12
         )
         AND (
           COALESCE("paymentChannel", 'legacy') <> 'flutterwave'
           OR "checkoutId" IN (
             SELECT id FROM "BookingCheckout"
             WHERE status IN ('paid', 'partially_refunded')
           )
         )
       RETURNING *`,
      [
        bookingId,
        lat,
        lng,
        address,
        city,
        state,
        country,
        postalCode,
        accuracy,
        normalizedCode,
        booking.businessId,
        userId,
      ],
    );

    if (startedBookings.length === 0) {
      const latest = await this.databaseService.query(
        `SELECT status, "codeVerifiedAt", "appointmentStartedAt"
         FROM "Booking" WHERE id = $1`,
        [bookingId],
      );
      if (
        latest[0]?.codeVerifiedAt ||
        latest[0]?.appointmentStartedAt ||
        latest[0]?.status === 'in-progress'
      ) {
        throw new ConflictException('Appointment has already been started');
      }
      throw new ConflictException(
        'Appointment state changed; refresh and try again',
      );
    }

    const startedBooking = startedBookings[0];

    // Notify the client in the background. Starting the appointment must not
    // wait for the push provider, otherwise a slow push request leaves the
    // vendor's verification button spinning.
    try {
      void this.notificationService
        .sendPushNotificationToUser(
          booking.clientId,
          'Appointment Started',
          'Your service provider has started your appointment. Enjoy your service!',
        )
        .catch((error) => {
          console.error(
            'Failed to send appointment started notification:',
            error,
          );
        });
    } catch (error) {
      console.error('Failed to send appointment started notification:', error);
    }

    return {
      success: true,
      message: 'Appointment started successfully',
      startedAt: startedBooking.appointmentStartedAt,
    };
  }

  // Submit client location for dispute resolution
  async submitClientLocation(
    bookingId: string,
    userId: string,
    lat: number,
    lng: number,
    address?: string,
    city?: string,
    state?: string,
    country?: string,
    postalCode?: string,
    accuracy?: number,
  ) {
    const bookings = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId],
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Verify user is the client who owns this booking
    if (booking.clientId !== userId) {
      throw new ForbiddenException(
        'Only the client can submit their location for this booking',
      );
    }

    // Update booking with client location data (overwrite any previous capture for live updates)
    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "clientStartLat" = $2,
           "clientStartLng" = $3,
           "clientStartAddress" = COALESCE($4, "clientStartAddress"),
           "clientStartCity" = COALESCE($5, "clientStartCity"),
           "clientStartState" = COALESCE($6, "clientStartState"),
           "clientStartCountry" = COALESCE($7, "clientStartCountry"),
           "clientStartPostalCode" = COALESCE($8, "clientStartPostalCode"),
           "clientStartAccuracy" = COALESCE($9, "clientStartAccuracy"),
           "clientLocationCapturedAt" = NOW(),
           "updatedAt" = NOW()
       WHERE id = $1`,
      [
        bookingId,
        lat,
        lng,
        address,
        city,
        state,
        country,
        postalCode,
        accuracy,
      ],
    );

    return {
      success: true,
      message: 'Client location saved successfully',
      capturedAt: new Date(),
    };
  }

  // Recurring appointment payment request methods
  async getPendingRecurringRequests(userId: string) {
    const requests = await this.databaseService.query(
      `SELECT r.*, 
              b.name as "businessName",
              s.name as "serviceName"
       FROM "RecurringAppointmentRequest" r
       JOIN "Business" b ON r."businessId" = b.id
       JOIN "Service" s ON r."serviceId" = s.id
       WHERE r."clientId" = $1 AND r.status = 'pending'
       ORDER BY r."scheduledDate" ASC`,
      [userId],
    );

    return requests;
  }

  async getRecurringRequests(userId: string) {
    return this.databaseService.query(
      `WITH recurring_series AS (
         SELECT b.*, s.name AS "serviceName",
                COALESCE(s.duration, 0) AS "serviceDuration",
                business.name AS "businessName"
         FROM "Booking" b
         JOIN "Service" s ON s.id = b."serviceId"
         JOIN "Business" business ON business.id = b."businessId"
         WHERE b."clientId" = $1
           AND b."isRecurring" = TRUE
           AND b."recurringRequestId" IS NULL
       ), occurrences AS (
         SELECT 'root:' || series.id AS id,
                series.id AS "seriesId",
                series.id AS "bookingId",
                NULL::text AS "recurringRequestId",
                1::integer AS "occurrenceNumber",
                series.date AS "scheduledDate",
                series.status,
                series.status AS "bookingStatus",
                series."paymentStatus",
                series."serviceId",
                series."serviceName",
                series."servicePrice",
                series."serviceDuration",
                series."businessId",
                series."businessName",
                series."staffId",
                series."recurrenceInterval",
                series."recurrencePattern",
                series."recurrenceEndDate",
                series.date AS "seriesStartDate",
                (
                  series.status IN ('pending', 'confirmed', 'completed', 'paid')
                  AND (series."recurrenceEndDate" IS NULL OR series."recurrenceEndDate" > NOW())
                ) AS "seriesActive",
                TRUE AS "isRoot",
                series."createdAt"
         FROM recurring_series series
         UNION ALL
         SELECT 'request:' || request.id AS id,
                series.id AS "seriesId",
                occurrence_booking.id AS "bookingId",
                request.id AS "recurringRequestId",
                request."occurrenceNumber",
                request."scheduledDate",
                request.status,
                occurrence_booking.status AS "bookingStatus",
                occurrence_booking."paymentStatus",
                series."serviceId",
                series."serviceName",
                request."servicePrice",
                request."serviceDuration",
                series."businessId",
                series."businessName",
                request."staffId",
                series."recurrenceInterval",
                series."recurrencePattern",
                series."recurrenceEndDate",
                series.date AS "seriesStartDate",
                (
                  series.status IN ('pending', 'confirmed', 'completed', 'paid')
                  AND (series."recurrenceEndDate" IS NULL OR series."recurrenceEndDate" > NOW())
                ) AS "seriesActive",
                FALSE AS "isRoot",
                request."createdAt"
         FROM "RecurringAppointmentRequest" request
         JOIN recurring_series series ON series.id = request."originalBookingId"
         LEFT JOIN LATERAL (
           SELECT booking.id, booking.status, booking."paymentStatus"
           FROM "Booking" booking
           WHERE booking."recurringRequestId" = request.id
           ORDER BY booking."createdAt" DESC
           LIMIT 1
         ) occurrence_booking ON TRUE
       )
       SELECT * FROM occurrences
       ORDER BY "scheduledDate" ASC, "occurrenceNumber" ASC, id ASC`,
      [userId],
    );
  }

  async approveRecurringRequest(
    userId: string,
    requestId: string,
    checkoutId: string,
  ) {
    if (!checkoutId) {
      throw new BadRequestException('A verified checkout ID is required');
    }
    const rows = await this.databaseService.query(
      `SELECT b.*, c.status AS "checkoutStatus", c."clientId" AS "checkoutClientId",
              r.status AS "requestStatus"
       FROM "Booking" b
       JOIN "BookingCheckout" c ON c.id = b."checkoutId"
       JOIN "RecurringAppointmentRequest" r ON r.id = b."recurringRequestId"
       WHERE r.id = $1 AND c.id = $2`,
      [requestId, checkoutId],
    );
    const booking = rows[0];
    if (
      !booking ||
      booking.clientId !== userId ||
      booking.checkoutClientId !== userId
    ) {
      throw new BadRequestException(
        'Recurring checkout does not belong to this client',
      );
    }
    if (
      booking.checkoutStatus !== 'paid' ||
      !['paid', 'confirmed'].includes(booking.requestStatus)
    ) {
      throw new BadRequestException('Recurring checkout has not been verified');
    }
    if (booking.status === 'confirmed') {
      await this.databaseService.query(
        `UPDATE "RecurringAppointmentRequest"
         SET status = 'confirmed', "updatedAt" = NOW()
         WHERE id = $1 AND status = 'paid'`,
        [requestId],
      );
      return this.findOne(booking.id, userId, 'client');
    }
    if (
      booking.status !== 'pending' ||
      booking.paymentStatus !== 'held_in_escrow'
    ) {
      throw new BadRequestException(
        'Recurring booking is not ready for approval',
      );
    }

    const approved = await this.databaseService.query(
      `WITH approved AS (
         UPDATE "Booking"
         SET status = 'confirmed', "vendorAccepted" = TRUE,
             "vendorAcceptedAt" = NOW(), "updatedAt" = NOW()
         WHERE id = $1 AND status = 'pending' AND "paymentStatus" = 'held_in_escrow'
         RETURNING id, "recurringRequestId"
       ), request_confirmed AS (
         UPDATE "RecurringAppointmentRequest"
         SET status = 'confirmed', "updatedAt" = NOW()
         WHERE id IN (SELECT "recurringRequestId" FROM approved)
           AND status = 'paid'
       )
       SELECT id FROM approved`,
      [booking.id],
    );
    if (approved.length === 0) {
      const current = await this.databaseService.query(
        `SELECT b.status AS "bookingStatus", r.status AS "requestStatus"
         FROM "Booking" b
         JOIN "RecurringAppointmentRequest" r ON r.id = b."recurringRequestId"
         WHERE b.id = $1 AND r.id = $2`,
        [booking.id, requestId],
      );
      if (
        current[0]?.bookingStatus === 'confirmed' &&
        current[0]?.requestStatus === 'confirmed'
      ) {
        return this.findOne(booking.id, userId, 'client');
      }
      throw new BadRequestException(
        'Recurring booking state changed; refresh and try again',
      );
    }
    return this.findOne(booking.id, userId, 'client');
  }

  async actionRecurringRequest(
    userId: string,
    requestId: string,
    action: 'skip' | 'cancel_series',
  ) {
    const requests = await this.databaseService.query(
      'SELECT * FROM "RecurringAppointmentRequest" WHERE id = $1',
      [requestId],
    );

    if (requests.length === 0) {
      throw new NotFoundException('Recurring request not found');
    }

    const request = requests[0];
    if (request.clientId !== userId) {
      throw new BadRequestException('Unauthorized');
    }

    if (action === 'skip') {
      if (request.status === 'skipped') {
        return { success: true, action };
      }
      if (request.status !== 'pending') {
        throw new BadRequestException('Only pending requests can be skipped');
      }

      const skipped = await this.databaseService.query(
        `UPDATE "RecurringAppointmentRequest"
         SET status = 'skipped', "updatedAt" = NOW()
         WHERE id = $1 AND status = 'pending'
         RETURNING id`,
        [requestId],
      );
      if (skipped.length === 0) {
        const current = await this.databaseService.query(
          'SELECT status FROM "RecurringAppointmentRequest" WHERE id = $1',
          [requestId],
        );
        if (current[0]?.status === 'skipped') {
          return { success: true, action };
        }
        throw new BadRequestException(
          'Recurring request state changed; refresh and try again',
        );
      }
      return { success: true, action };
    }

    if (action !== 'cancel_series') {
      throw new BadRequestException('Unsupported recurring request action');
    }
    if (!request.originalBookingId) {
      throw new BadRequestException('Recurring series is unavailable');
    }

    return this.stopRecurringSeries(userId, request.originalBookingId);
  }

  async cancelRecurringSeries(userId: string, seriesId: string) {
    const rows = await this.databaseService.query(
      `SELECT id, "clientId", "isRecurring", "recurringRequestId"
       FROM "Booking"
       WHERE id = $1`,
      [seriesId],
    );
    const series = rows[0];
    if (!series) {
      throw new NotFoundException('Recurring series not found');
    }
    if (series.clientId !== userId) {
      throw new BadRequestException('Unauthorized');
    }
    if (series.isRecurring !== true || series.recurringRequestId) {
      throw new BadRequestException('Booking is not a recurring series');
    }

    return this.stopRecurringSeries(userId, series.id);
  }

  private async stopRecurringSeries(userId: string, seriesId: string) {
    // Preflight every already-paid future occurrence before changing the series.
    // The stop statement below also locks pending requests so a payment callback
    // cannot race past cancellation and leave paid money on a stopped series.
    const knownPaidOccurrences = await this.databaseService.query(
      `SELECT b.id, b.date, b.status, b."paymentStatus", b."paymentChannel",
              r.id AS "requestId"
       FROM "Booking" b
       JOIN "RecurringAppointmentRequest" r
         ON r.id = b."recurringRequestId"
       WHERE r."originalBookingId" = $1
         AND r.status IN ('paid', 'confirmed')
         AND b.date > NOW()
         AND b.status NOT IN ('cancelled', 'rejected', 'expired', 'refunded', 'completed')
       ORDER BY b.date ASC`,
      [seriesId],
    );
    for (const occurrence of knownPaidOccurrences) {
      const quote = await this.bookingRefundService.getCancellationQuote(
        occurrence.id,
        userId,
        'client',
      );
      if (!quote.eligible) {
        throw new BadRequestException(
          `Cannot cancel the series: ${quote.reason || 'a paid occurrence is not eligible for cancellation'}`,
        );
      }
    }

    const knownPaidRequestIds = knownPaidOccurrences.map(
      (occurrence) => occurrence.requestId,
    );
    const stopRows = await this.databaseService.query(
      `WITH locked_requests AS (
         SELECT r.id, r.status
         FROM "RecurringAppointmentRequest" r
         WHERE r."originalBookingId" = $1
           AND (
             r.status = 'pending'
             OR (
               r.status IN ('paid', 'confirmed')
               AND EXISTS (
                 SELECT 1
                 FROM "Booking" b
                 WHERE b."recurringRequestId" = r.id
                   AND b.date > NOW()
                   AND b.status NOT IN ('cancelled', 'rejected', 'expired', 'refunded', 'completed')
               )
             )
           )
         ORDER BY r.id
         FOR UPDATE
       ), stopped AS (
         UPDATE "Booking"
         SET "recurrenceEndDate" = NOW(), "updatedAt" = NOW()
         WHERE id = $1
           AND NOT EXISTS (
             SELECT 1 FROM locked_requests unexpected
             WHERE unexpected.status IN ('paid', 'confirmed')
               AND unexpected.id <> ALL($2::text[])
           )
         RETURNING id
       ), cancelled AS (
         UPDATE "RecurringAppointmentRequest" r
         SET status = 'cancelled', "updatedAt" = NOW()
         FROM locked_requests locked
         WHERE r.id = locked.id
           AND r.status = 'pending'
           AND EXISTS (SELECT 1 FROM stopped)
       )
       SELECT stop_result.stopped AS "seriesStopped",
              locked.id AS "requestId", locked.status
       FROM (SELECT EXISTS (SELECT 1 FROM stopped) AS stopped) stop_result
       LEFT JOIN locked_requests locked
         ON stop_result.stopped AND locked.status IN ('paid', 'confirmed')
       ORDER BY locked.id`,
      [seriesId, knownPaidRequestIds],
    );
    if (stopRows[0]?.seriesStopped !== true) {
      throw new BadRequestException(
        'Recurring series state changed during cancellation; refresh and try again',
      );
    }
    const paidRequests = stopRows.filter((row) => row.requestId);

    const paidOccurrences =
      paidRequests.length > 0
        ? await this.databaseService.query(
            `SELECT b.id, b.date, b.status, b."paymentStatus", b."paymentChannel",
                    r.id AS "requestId"
             FROM "Booking" b
             JOIN "RecurringAppointmentRequest" r
               ON r.id = b."recurringRequestId"
             WHERE r.id = ANY($1::text[])
               AND b.date > NOW()
               AND b.status NOT IN ('cancelled', 'rejected', 'expired', 'refunded', 'completed')
             ORDER BY b.date ASC`,
            [paidRequests.map((row) => row.requestId)],
          )
        : [];

    const knownRequestIds = new Set(
      knownPaidOccurrences.map((occurrence) => occurrence.requestId),
    );
    for (const occurrence of paidOccurrences) {
      if (knownRequestIds.has(occurrence.requestId)) continue;
      const quote = await this.bookingRefundService.getCancellationQuote(
        occurrence.id,
        userId,
        'client',
      );
      if (!quote.eligible) {
        throw new BadRequestException(
          `Cannot cancel the series: ${quote.reason || 'a paid occurrence is not eligible for cancellation'}`,
        );
      }
    }

    const cancelledBookingIds: string[] = [];
    for (const occurrence of paidOccurrences) {
      await this.cancelBooking(occurrence.id, userId, 'client');
      await this.databaseService.query(
        `UPDATE "RecurringAppointmentRequest"
         SET status = 'cancelled', "updatedAt" = NOW()
         WHERE id = $1 AND status IN ('paid', 'confirmed')`,
        [occurrence.requestId],
      );
      cancelledBookingIds.push(occurrence.id);
    }

    return {
      success: true,
      action: 'cancel_series',
      cancelledBookingIds,
    };
  }

  /**
   * Send receipt email with image attachment after payment
   */
  private async sendReceiptEmail(
    booking: any,
    client: any,
    service: any,
    business: any,
    servicePrice: number,
  ) {
    try {
      // Generate receipt number
      const receiptNumber = generateReceiptNumber(booking.id, new Date());
      const transactionId = generateTransactionId(booking.id);

      // Extract location from notes
      const extractLocation = (notes: string): string => {
        if (!notes) return 'N/A';
        const addressMatch = notes.match(/Address:\s*(.+?)(?:\s*\||$)/i);
        return addressMatch ? addressMatch[1].trim() : 'N/A';
      };

      // Prepare receipt data
      const receiptData: ReceiptData = {
        receiptNumber,
        date: new Date().toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        time: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        clientName: client.name,
        clientEmail: client.email,
        businessName: business.name,
        businessAddress: business.address || 'N/A',
        serviceName: service.name,
        appointmentDate: new Date(booking.date).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        appointmentTime: new Date(booking.date).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        location: extractLocation(booking.notes),
        serviceAmount: servicePrice,
        bookingFee: 0,
        discount: 0,
        totalPaid: servicePrice,
        paymentMethod: 'Wallet Payment',
        paymentStatus: 'Paid',
        transactionId,
        paymentDate: new Date().toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
      };

      // Generate HTML for receipt (used for logging, not for image generation)
      const html = generateReceiptHTML(receiptData);

      // Beautiful HTML email receipt with brand styling
      const emailHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #F9F2F5;">
          <table role="presentation" style="width: 100%; border-collapse: collapse; background-color: #F9F2F5;">
            <tr>
              <td align="center" style="padding: 40px 20px;">
                <table role="presentation" style="max-width: 600px; width: 100%; border-collapse: collapse;">
                  
                  <!-- Header with Logo -->
                  <tr>
                    <td style="background-color: #FFFFFF; border-radius: 20px 20px 0 0; padding: 30px; text-align: center;">
                      <img src="${process.env.RECEIPT_LOGO_URL || 'https://beautcia-backend.vercel.app/logo.png'}" alt="Beautcia" style="width: 80px; height: 80px; margin-bottom: 10px;" />
                      <h1 style="color: #FF3B8D; font-size: 36px; margin: 10px 0; letter-spacing: 2px;">BEAUTCIA</h1>
                      <p style="color: #666; font-size: 14px; margin: 0;">Book. Pay. Glow.</p>
                    </td>
                  </tr>
                  
                  <!-- Receipt Title -->
                  <tr>
                    <td style="background-color: #FFFFFF; padding: 30px; text-align: center;">
                      <h2 style="color: #1A1A1A; font-size: 28px; margin: 0 0 10px 0;">PAYMENT RECEIPT</h2>
                      <p style="color: #666; font-size: 14px; margin: 0;">Thank you for choosing Beautcia</p>
                    </td>
                  </tr>
                  
                  <!-- Receipt Number Card -->
                  <tr>
                    <td style="background-color: #FFF7FA; padding: 20px; border: 1px solid #F6D8E5;">
                      <table role="presentation" style="width: 100%;">
                        <tr>
                          <td style="text-align: center;">
                            <p style="color: #999; font-size: 12px; margin: 0 0 5px 0; text-transform: uppercase; letter-spacing: 0.5px;">Receipt Number</p>
                            <p style="color: #1A1A1A; font-size: 20px; font-weight: bold; margin: 0;">${receiptNumber}</p>
                          </td>
                          <td style="text-align: center; border-left: 1px solid #F6D8E5;">
                            <p style="color: #999; font-size: 12px; margin: 0 0 5px 0; text-transform: uppercase; letter-spacing: 0.5px;">Date</p>
                            <p style="color: #1A1A1A; font-size: 16px; font-weight: 600; margin: 0;">${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  
                  <!-- Greeting -->
                  <tr>
                    <td style="background-color: #FFFFFF; padding: 30px;">
                      <p style="color: #1A1A1A; font-size: 16px; margin: 0 0 15px 0;">Hello <strong>${client.name}</strong>,</p>
                      <p style="color: #666; font-size: 14px; line-height: 1.6; margin: 0;">Thank you for your payment! Your appointment has been successfully booked and paid for. Below are your payment details:</p>
                    </td>
                  </tr>
                  
                  <!-- Payment Details Card -->
                  <tr>
                    <td style="padding: 0 20px;">
                      <table role="presentation" style="width: 100%; background-color: #FFFFFF; border-radius: 12px; border: 1px solid #EEE;">
                        <tr>
                          <td style="padding: 20px;">
                            <h3 style="color: #FF3B8D; font-size: 16px; margin: 0 0 15px 0; text-transform: uppercase; letter-spacing: 0.5px;">Payment Details</h3>
                            
                            <table role="presentation" style="width: 100%;">
                              <tr>
                                <td style="padding: 10px 0; border-bottom: 1px dashed #EEE;">
                                  <p style="color: #666; font-size: 14px; margin: 0;">Service</p>
                                </td>
                                <td style="padding: 10px 0; border-bottom: 1px dashed #EEE; text-align: right;">
                                  <p style="color: #1A1A1A; font-size: 14px; font-weight: 600; margin: 0;">${service.name}</p>
                                </td>
                              </tr>
                              <tr>
                                <td style="padding: 10px 0; border-bottom: 1px dashed #EEE;">
                                  <p style="color: #666; font-size: 14px; margin: 0;">Business</p>
                                </td>
                                <td style="padding: 10px 0; border-bottom: 1px dashed #EEE; text-align: right;">
                                  <p style="color: #1A1A1A; font-size: 14px; font-weight: 600; margin: 0;">${business.name}</p>
                                </td>
                              </tr>
                              <tr>
                                <td style="padding: 10px 0; border-bottom: 1px dashed #EEE;">
                                  <p style="color: #666; font-size: 14px; margin: 0;">Appointment Date</p>
                                </td>
                                <td style="padding: 10px 0; border-bottom: 1px dashed #EEE; text-align: right;">
                                  <p style="color: #1A1A1A; font-size: 14px; font-weight: 600; margin: 0;">${new Date(booking.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                                </td>
                              </tr>
                              <tr>
                                <td style="padding: 10px 0; border-bottom: 1px dashed #EEE;">
                                  <p style="color: #666; font-size: 14px; margin: 0;">Transaction ID</p>
                                </td>
                                <td style="padding: 10px 0; border-bottom: 1px dashed #EEE; text-align: right;">
                                  <p style="color: #1A1A1A; font-size: 14px; font-weight: 600; margin: 0;">${transactionId}</p>
                                </td>
                              </tr>
                              <tr>
                                <td style="padding: 10px 0; border-bottom: 1px dashed #EEE;">
                                  <p style="color: #666; font-size: 14px; margin: 0;">Payment Method</p>
                                </td>
                                <td style="padding: 10px 0; border-bottom: 1px dashed #EEE; text-align: right;">
                                  <p style="color: #1A1A1A; font-size: 14px; font-weight: 600; margin: 0;">Wallet Payment</p>
                                </td>
                              </tr>
                              <tr>
                                <td style="padding: 10px 0;">
                                  <p style="color: #666; font-size: 14px; margin: 0;">Status</p>
                                </td>
                                <td style="padding: 10px 0; text-align: right;">
                                  <p style="color: #22C55E; font-size: 14px; font-weight: 700; margin: 0;">✓ PAID</p>
                                </td>
                              </tr>
                            </table>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  
                  <!-- Total Amount Card -->
                  <tr>
                    <td style="padding: 20px;">
                      <table role="presentation" style="width: 100%; background: linear-gradient(135deg, #FF3B8D 0%, #FF6CA8 100%); border-radius: 12px;">
                        <tr>
                          <td style="padding: 25px; text-align: center;">
                            <p style="color: #FFFFFF; font-size: 14px; margin: 0 0 10px 0; opacity: 0.9;">Total Amount Paid</p>
                            <p style="color: #FFFFFF; font-size: 42px; font-weight: bold; margin: 0;">₦${servicePrice.toLocaleString()}</p>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  
                  <!-- Thank You Section -->
                  <tr>
                    <td style="background-color: #FFFFFF; padding: 30px; border-radius: 0 0 20px 20px; text-align: center;">
                      <div style="background-color: #FFF7FA; border-radius: 12px; padding: 20px; margin-bottom: 20px;">
                        <p style="font-size: 32px; margin: 0 0 10px 0;">❤️</p>
                        <p style="color: #1A1A1A; font-size: 16px; font-weight: 600; margin: 0 0 5px 0;">Thank you for using Beautcia!</p>
                        <p style="color: #666; font-size: 14px; margin: 0;">We look forward to serving you again.</p>
                      </div>
                      
                      <p style="color: #888; font-size: 12px; line-height: 1.6; margin: 20px 0 0 0;">
                        This is an electronically generated receipt and does not require a signature.<br/>
                        For support, contact us at <a href="mailto:support@beautcia.com" style="color: #FF3B8D; text-decoration: none;">support@beautcia.com</a>
                      </p>
                      
                      <div style="margin-top: 20px; padding-top: 20px; border-top: 1px solid #EEE;">
                        <p style="color: #FF6CA8; font-size: 14px; font-style: italic; margin: 0;">Team Beautcia</p>
                      </div>
                    </td>
                  </tr>
                  
                  <!-- Footer -->
                  <tr>
                    <td style="padding: 20px; text-align: center;">
                      <p style="color: #999; font-size: 12px; margin: 0;">
                        Follow us: Instagram | Facebook | TikTok @beautcia.app<br/>
                        <a href="https://www.beautcia.com" style="color: #FF3B8D; text-decoration: none;">www.beautcia.com</a>
                      </p>
                    </td>
                  </tr>
                  
                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
      `;

      // Send beautiful HTML email receipt
      console.log('Sending receipt email to:', client.email);
      await this.emailService.sendEmail(
        client.email,
        `Payment Receipt - ${receiptNumber}`,
        emailHtml,
      );
      console.log(
        `Receipt email sent to ${client.email} for booking ${booking.id}`,
      );
    } catch (error) {
      console.error('Failed to send receipt email:', error);
      // Don't throw - receipt email failure shouldn't break payment flow
    }
  }
}

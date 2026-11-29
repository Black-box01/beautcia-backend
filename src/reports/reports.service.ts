import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateReportDto } from './dto/create-report.dto';

@Injectable()
export class ReportsService {
  constructor(private readonly databaseService: DatabaseService) {}

  async create(userId: string, createReportDto: CreateReportDto) {
    const {
      bookingId,
      reason,
      description,
      attachments,
      paymentAmount,
      paymentDescription,
    } = createReportDto;

    // Check if booking exists
    const bookings = await this.databaseService.query(
      `SELECT b.*, s.duration 
       FROM "Booking" b 
       JOIN "Service" s ON b."serviceId" = s.id 
       WHERE b.id = $1`,
      [bookingId],
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Determine if user is client or business owner
    const isClient = booking.clientId === userId;
    const isBusinessOwner = booking.businessId === userId;

    if (!isClient && !isBusinessOwner) {
      throw new BadRequestException(
        'You can only report bookings you are involved in',
      );
    }

    // Validate reporting window: Start Time <= Now <= End Time + 30 mins
    const now = new Date();
    const startTime = new Date(booking.date);
    const endTime = new Date(startTime.getTime() + booking.duration * 60000);
    const reportWindowEnd = new Date(endTime.getTime() + 30 * 60000);

    if (now < startTime) {
      throw new BadRequestException(
        'You cannot report an appointment before it has started.',
      );
    }

    if (now > reportWindowEnd) {
      throw new BadRequestException(
        'The reporting window has closed (30 minutes after appointment end).',
      );
    }

    // Insert report with optional attachments and payment details
    const result = await this.databaseService.query(
      `INSERT INTO "Report" ("bookingId", "userId", "reason", "description", "attachments", "paymentAmount", "paymentDescription")
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        bookingId,
        userId,
        reason,
        description || null,
        attachments || [],
        paymentAmount || null,
        paymentDescription || null,
      ],
    );

    return result[0];
  }

  async findAll() {
    const reports = await this.databaseService.query(`
      SELECT r.*, 
             b.date as "bookingDate",
             u.name as "reporterName",
             u.email as "reporterEmail",
             bus.name as "businessName"
      FROM "Report" r
      LEFT JOIN "Booking" b ON r."bookingId" = b.id
      LEFT JOIN "User" u ON r."userId" = u.id
      LEFT JOIN "Business" bus ON b."businessId" = bus.id
      ORDER BY r."createdAt" DESC
    `);

    console.log(`[Reports Service] Found ${reports.length} reports`);
    if (reports.length > 0) {
      console.log('[Reports Service] Sample report:', reports[0]);
    }

    return reports;
  }

  async findByUser(userId: string) {
    return this.databaseService.query(
      `SELECT r.*, 
              b.date as "bookingDate",
              bus.name as "businessName",
              s.name as "serviceName"
       FROM "Report" r
       JOIN "Booking" b ON r."bookingId" = b.id
       JOIN "Business" bus ON b."businessId" = bus.id
       JOIN "Service" s ON b."serviceId" = s.id
       WHERE r."userId" = $1
       ORDER BY r."createdAt" DESC`,
      [userId],
    );
  }

  async resolve(id: string) {
    const result = await this.databaseService.query(
      `UPDATE "Report" SET status = 'resolved', "updatedAt" = NOW() WHERE id = $1 RETURNING *`,
      [id],
    );

    if (result.length === 0) {
      throw new NotFoundException('Report not found');
    }
    return result[0];
  }

  async getReportsByBookingId(bookingId: string) {
    return this.databaseService.query(
      'SELECT * FROM "Report" WHERE "bookingId" = $1',
      [bookingId],
    );
  }

  /**
   * Admin: Create a dispute/report without participant or time window checks
   */
  async adminCreate(body: {
    bookingId: string;
    userId: string;
    reason: string;
    description?: string;
    status?: string;
    priority?: string;
  }) {
    const { bookingId, userId, reason, description, status, priority } = body;

    // Verify booking exists
    const bookings = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId],
    );
    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    // Verify user exists
    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [userId],
    );
    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }

    const result = await this.databaseService.query(
      `INSERT INTO "Report" (id, "bookingId", "userId", "reason", "description", "status", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
       RETURNING *`,
      [
        (await import('uuid')).v4(),
        bookingId,
        userId,
        reason,
        description || null,
        status || 'pending',
      ],
    );

    return result[0];
  }
}

import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { EmailService } from '../email/email.service';

@Injectable()
export class BookingService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService
  ) {}

  async create(userId: string, createBookingDto: CreateBookingDto) {
    // First, get the service to find the business
    const services = await this.databaseService.query(
      'SELECT * FROM "Service" WHERE id = $1',
      [createBookingDto.serviceId]
    );

    if (services.length === 0) {
      throw new NotFoundException('Service not found');
    }

    const service = services[0];
    
    // Get business details
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [service.businessId]
    );
    
    if (businesses.length === 0) {
      throw new NotFoundException('Business not found');
    }
    
    const business = businesses[0];

    // If staff is specified, verify they belong to the business
    if (createBookingDto.staffId) {
      const staff = await this.databaseService.query(
        'SELECT * FROM "Staff" WHERE id = $1',
        [createBookingDto.staffId]
      );

      if (staff.length === 0 || staff[0].businessId !== business.id) {
        throw new BadRequestException('Staff does not belong to the business');
      }
    }

    const newBookings = await this.databaseService.query(
      `INSERT INTO "Booking" (id, date, status, notes, "clientId", "serviceId", "businessId", "staffId", "createdAt", "updatedAt") 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW()) 
       RETURNING *`,
      [
        (await import('uuid')).v4(),
        new Date(createBookingDto.date),
        'pending',
        createBookingDto.notes || null,
        userId,
        createBookingDto.serviceId,
        business.id,
        createBookingDto.staffId || null
      ]
    );

    const booking = newBookings[0];
    
    // Get related data
    const clients = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [booking.clientId]
    );
    
    const servicesData = await this.databaseService.query(
      'SELECT * FROM "Service" WHERE id = $1',
      [booking.serviceId]
    );
    
    const businessesData = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [booking.businessId]
    );
    
    let staffData = null;
    if (booking.staffId) {
      const staff = await this.databaseService.query(
        'SELECT * FROM "Staff" WHERE id = $1',
        [booking.staffId]
      );
      staffData = staff.length > 0 ? staff[0] : null;
    }

    const result = {
      ...booking,
      client: clients.length > 0 ? clients[0] : null,
      service: servicesData.length > 0 ? servicesData[0] : null,
      business: businessesData.length > 0 ? businessesData[0] : null,
      staff: staffData
    };

    // Send notification to business owner
    await this.sendBookingNotificationToBusinessOwner(result, business, clients[0]);

    return result;
  }

  async findAllForClient(userId: string) {
    const bookings = await this.databaseService.query(
      `SELECT b.*, 
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName", s.description as "serviceDescription", 
              s.category as "serviceCategory", s.price as "servicePrice",
              s.duration as "serviceDuration", s."imageUrl" as "serviceImageUrl",
              s."onSitePrice" as "serviceOnSitePrice", s."homeServicePrice" as "serviceHomeServicePrice",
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
      [userId]
    );

    // Add related data
    const bookingsWithDetails = await Promise.all(
      bookings.map(async (booking) => {
        return {
          ...booking,
          client: {
            id: booking.clientId,
            email: booking.clientEmail,
            name: booking.clientName,
            role: 'client'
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
            homeServicePrice: booking.serviceHomeServicePrice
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
            profileImageUrl: booking.businessProfileImageUrl
          },
          staff: booking.staffId ? {
            id: booking.staffId,
            name: booking.staffName,
            title: booking.staffTitle,
            specialization: booking.staffSpecialization,
            rating: booking.staffRating,
            reviewCount: booking.staffReviewCount,
            profileImageUrl: booking.staffProfileImageUrl
          } : null
        };
      })
    );

    return bookingsWithDetails;
  }

  async findAllForBusiness(businessId: string) {
    const bookings = await this.databaseService.query(
      `SELECT b.*, 
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName",
              st.name as "staffName"
       FROM "Booking" b
       JOIN "User" u ON b."clientId" = u.id
       JOIN "Service" s ON b."serviceId" = s.id
       LEFT JOIN "Staff" st ON b."staffId" = st.id
       WHERE b."businessId" = $1
       ORDER BY b.date ASC`,
      [businessId]
    );

    // Add related data
    const bookingsWithDetails = await Promise.all(
      bookings.map(async (booking) => {
        const businesses = await this.databaseService.query(
          'SELECT * FROM "Business" WHERE id = $1',
          [booking.businessId]
        );
        
        return {
          ...booking,
          client: {
            id: booking.clientId,
            email: booking.clientEmail,
            name: booking.clientName,
            role: 'client'
          },
          service: {
            id: booking.serviceId,
            name: booking.serviceName
          },
          business: businesses.length > 0 ? businesses[0] : null,
          staff: booking.staffId ? {
            id: booking.staffId,
            name: booking.staffName
          } : null
        };
      })
    );

    return bookingsWithDetails;
  }

  async findAllForStaff(staffId: string) {
    const bookings = await this.databaseService.query(
      `SELECT b.*, 
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName",
              bus.name as "businessName"
       FROM "Booking" b
       JOIN "User" u ON b."clientId" = u.id
       JOIN "Service" s ON b."serviceId" = s.id
       JOIN "Business" bus ON b."businessId" = bus.id
       WHERE b."staffId" = $1
       ORDER BY b.date ASC`,
      [staffId]
    );

    // Add related data
    const bookingsWithDetails = await Promise.all(
      bookings.map(async (booking) => {
        const staff = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [booking.staffId]
        );
        
        return {
          ...booking,
          client: {
            id: booking.clientId,
            email: booking.clientEmail,
            name: booking.clientName,
            role: 'client'
          },
          service: {
            id: booking.serviceId,
            name: booking.serviceName
          },
          business: {
            id: booking.businessId,
            name: booking.businessName
          },
          staff: staff.length > 0 ? staff[0] : null
        };
      })
    );

    return bookingsWithDetails;
  }

  async findOne(id: string, userId: string) {
    const bookings = await this.databaseService.query(
      `SELECT b.*, 
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName",
              bus.name as "businessName",
              st.name as "staffName"
       FROM "Booking" b
       JOIN "User" u ON b."clientId" = u.id
       JOIN "Service" s ON b."serviceId" = s.id
       JOIN "Business" bus ON b."businessId" = bus.id
       LEFT JOIN "Staff" st ON b."staffId" = st.id
       WHERE b.id = $1`,
      [id]
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];
    
    // Check if user has permission to view this booking
    if (booking.clientId !== userId && booking.businessId !== userId) {
      // Check if user is the staff member
      if (booking.staffId && booking.staffId !== userId) {
        throw new BadRequestException('Unauthorized to view this booking');
      }
    }
    
    // Get related data
    const clients = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [booking.clientId]
    );
    
    const services = await this.databaseService.query(
      'SELECT * FROM "Service" WHERE id = $1',
      [booking.serviceId]
    );
    
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [booking.businessId]
    );
    
    let staffData = null;
    if (booking.staffId) {
      const staff = await this.databaseService.query(
        'SELECT * FROM "Staff" WHERE id = $1',
        [booking.staffId]
      );
      staffData = staff.length > 0 ? staff[0] : null;
    }

    return {
      ...booking,
      client: clients.length > 0 ? clients[0] : null,
      service: services.length > 0 ? services[0] : null,
      business: businesses.length > 0 ? businesses[0] : null,
      staff: staffData
    };
  }

  async update(id: string, userId: string, updateBookingDto: UpdateBookingDto) {
    // First, get the booking to check permissions
    const bookings = await this.databaseService.query(
      `SELECT b.*, bus."ownerId" as "businessOwnerId"
       FROM "Booking" b
       JOIN "Business" bus ON b."businessId" = bus.id
       WHERE b.id = $1`,
      [id]
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];
    
    // Only business owner can update the booking
    if (booking.businessOwnerId !== userId) {
      throw new BadRequestException('Unauthorized to update this booking');
    }

    // If staff is being updated, verify they belong to the business
    if (updateBookingDto.staffId) {
      const staff = await this.databaseService.query(
        'SELECT * FROM "Staff" WHERE id = $1',
        [updateBookingDto.staffId]
      );

      if (staff.length === 0 || staff[0].businessId !== booking.businessId) {
        throw new BadRequestException('Staff does not belong to the business');
      }
    }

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
      
      if (fields.length === 0) {
        // If no fields to update, just fetch the booking
        return await this.findOne(id, userId);
      }
      
      values.push(id); // Add id for WHERE clause
      
      const query = `UPDATE "Booking" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${index} RETURNING *`;
      const updatedBookings = await this.databaseService.query(query, values);

      if (updatedBookings.length === 0) {
        throw new NotFoundException(`Booking with ID ${id} not found`);
      }

      const updatedBooking = updatedBookings[0];
      
      // Get related data
      const clients = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [updatedBooking.clientId]
      );
      
      const services = await this.databaseService.query(
        'SELECT * FROM "Service" WHERE id = $1',
        [updatedBooking.serviceId]
      );
      
      const businesses = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [updatedBooking.businessId]
      );
      
      let staffData = null;
      if (updatedBooking.staffId) {
        const staff = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [updatedBooking.staffId]
        );
        staffData = staff.length > 0 ? staff[0] : null;
      }

      return {
        ...updatedBooking,
        client: clients.length > 0 ? clients[0] : null,
        service: services.length > 0 ? services[0] : null,
        business: businesses.length > 0 ? businesses[0] : null,
        staff: staffData
      };
    } catch (error) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
  }

  async updateStatus(id: string, userId: string, status: string) {
    // First, get the booking to check permissions
    const bookings = await this.databaseService.query(
      `SELECT b.*, 
              bus."ownerId" as "businessOwnerId",
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName",
              st.name as "staffName"
       FROM "Booking" b
       JOIN "Business" bus ON b."businessId" = bus.id
       JOIN "User" u ON b."clientId" = u.id
       JOIN "Service" s ON b."serviceId" = s.id
       LEFT JOIN "Staff" st ON b."staffId" = st.id
       WHERE b.id = $1`,
      [id]
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];
    
    // Check if user has permission to update status
    const isBusinessOwner = booking.businessOwnerId === userId;
    const isClient = booking.clientId === userId;
    const isStaff = booking.staffId === userId;

    if (!isBusinessOwner && !isClient && !isStaff) {
      throw new BadRequestException('Unauthorized to update this booking status');
    }

    try {
      const updatedBookings = await this.databaseService.query(
        'UPDATE "Booking" SET status = $1, "updatedAt" = NOW() WHERE id = $2 RETURNING *',
        [status, id]
      );

      if (updatedBookings.length === 0) {
        throw new NotFoundException(`Booking with ID ${id} not found`);
      }

      const updatedBooking = updatedBookings[0];
      
      // Get related data
      const clients = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [updatedBooking.clientId]
      );
      
      const services = await this.databaseService.query(
        'SELECT * FROM "Service" WHERE id = $1',
        [updatedBooking.serviceId]
      );
      
      const businesses = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [updatedBooking.businessId]
      );
      
      let staffData = null;
      if (updatedBooking.staffId) {
        const staff = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE id = $1',
          [updatedBooking.staffId]
        );
        staffData = staff.length > 0 ? staff[0] : null;
      }

      return {
        ...updatedBooking,
        client: clients.length > 0 ? clients[0] : null,
        service: services.length > 0 ? services[0] : null,
        business: businesses.length > 0 ? businesses[0] : null,
        staff: staffData
      };
    } catch (error) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
  }

  async remove(id: string, userId: string) {
    // First, get the booking to check permissions
    const bookings = await this.databaseService.query(
      `SELECT b.*, bus."ownerId" as "businessOwnerId"
       FROM "Booking" b
       JOIN "Business" bus ON b."businessId" = bus.id
       WHERE b.id = $1`,
      [id]
    );

    if (bookings.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    const booking = bookings[0];
    
    // Only business owner can delete the booking
    if (booking.businessOwnerId !== userId) {
      throw new BadRequestException('Unauthorized to delete this booking');
    }

    try {
      const deletedBookings = await this.databaseService.query(
        'DELETE FROM "Booking" WHERE id = $1 RETURNING *',
        [id]
      );

      if (deletedBookings.length === 0) {
        throw new NotFoundException(`Booking with ID ${id} not found`);
      }

      return deletedBookings[0];
    } catch (error) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
  }

  private async sendBookingNotificationToBusinessOwner(booking: any, business: any, client: any) {
    try {
      // Get business owner details
      const owners = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [business.ownerId]
      );

      if (owners.length > 0) {
        const owner = owners[0];
        
        // Send email notification to business owner
        const bookingDate = new Date(booking.date);
        const formattedDate = bookingDate.toLocaleDateString();
        const formattedTime = bookingDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        
        const bookingDetails = {
          serviceName: booking.service?.name || 'Service',
          date: formattedDate,
          time: formattedTime,
          clientName: client?.name || 'Client'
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
          `
        );
      }
    } catch (error) {
      console.error('Failed to send notification to business owner:', error);
    }
  }
}
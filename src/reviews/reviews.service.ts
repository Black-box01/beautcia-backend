import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class ReviewsService {
  constructor(private readonly databaseService: DatabaseService) {}

  async findAll() {
    const reviews = await this.databaseService.query(
      `SELECT r.*, 
              u.name as "clientName", u.email as "clientEmail",
              b.name as "businessName", b.email as "businessEmail", b.phone as "businessPhone",
              s.name as "serviceName"
       FROM "Review" r
       LEFT JOIN "User" u ON r."clientId" = u.id
       LEFT JOIN "Business" b ON r."businessId" = b.id
       LEFT JOIN "Service" s ON r."serviceId" = s.id
       ORDER BY r.timestamp DESC`,
    );

    return reviews.map((review) => ({
      ...review,
      client: review.clientName
        ? { name: review.clientName, email: review.clientEmail }
        : null,
      business: review.businessName
        ? {
            name: review.businessName,
            email: review.businessEmail,
            phone: review.businessPhone,
          }
        : null,
      service: review.serviceName ? { name: review.serviceName } : null,
    }));
  }

  async createBusinessReview(
    clientId: string,
    businessId: string,
    rating: number,
    comment?: string,
  ) {
    // Validate rating
    if (rating < 1 || rating > 5) {
      throw new Error('Rating must be between 1 and 5');
    }

    // Check if client has booked with this business (completed or paid status)
    const bookings = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE "clientId" = $1 AND "businessId" = $2 AND status IN ($3, $4)',
      [clientId, businessId, 'completed', 'paid'],
    );

    if (bookings.length === 0) {
      throw new Error(
        'Client must have a completed booking with this business to leave a review',
      );
    }

    const newReviews = await this.databaseService.query(
      `INSERT INTO "Review" (id, rating, comment, "clientId", "businessId", timestamp) 
       VALUES ($1, $2, $3, $4, $5, NOW()) 
       RETURNING *`,
      [
        (await import('uuid')).v4(),
        rating,
        comment || null,
        clientId,
        businessId,
      ],
    );

    const review = newReviews[0];

    // Get client and business details
    const clients = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [review.clientId],
    );

    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [review.businessId],
    );

    // Update business rating
    await this.updateBusinessRating(businessId);

    return {
      ...review,
      client: clients.length > 0 ? clients[0] : null,
      business: businesses.length > 0 ? businesses[0] : null,
    };
  }

  /**
   * Admin: Create a business review on behalf of any client (bypasses booking check)
   */
  async createAdminBusinessReview(
    clientId: string,
    businessId: string,
    rating: number,
    comment?: string,
  ) {
    if (rating < 1 || rating > 5) {
      throw new Error('Rating must be between 1 and 5');
    }

    // Verify client exists
    const clients = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [clientId],
    );
    if (clients.length === 0) {
      throw new NotFoundException('Client not found');
    }

    // Verify business exists
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [businessId],
    );
    if (businesses.length === 0) {
      throw new NotFoundException('Business not found');
    }

    const newReviews = await this.databaseService.query(
      `INSERT INTO "Review" (id, rating, comment, "clientId", "businessId", timestamp) 
       VALUES ($1, $2, $3, $4, $5, NOW()) 
       RETURNING *`,
      [
        (await import('uuid')).v4(),
        rating,
        comment || null,
        clientId,
        businessId,
      ],
    );

    const review = newReviews[0];

    // Update business rating
    await this.updateBusinessRating(businessId);

    return {
      ...review,
      client: clients[0],
      business: businesses[0],
    };
  }

  async createServiceReview(
    clientId: string,
    serviceId: string,
    rating: number,
    comment?: string,
  ) {
    // Validate rating
    if (rating < 1 || rating > 5) {
      throw new Error('Rating must be between 1 and 5');
    }

    // Check if client has booked this service
    const services = await this.databaseService.query(
      'SELECT * FROM "Service" WHERE id = $1',
      [serviceId],
    );

    if (services.length === 0) {
      throw new NotFoundException('Service not found');
    }

    const service = services[0];

    const bookings = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE "clientId" = $1 AND "serviceId" = $2 AND status IN ($3, $4)',
      [clientId, serviceId, 'completed', 'paid'],
    );

    if (bookings.length === 0) {
      throw new Error(
        'Client must have a completed booking for this service to leave a review',
      );
    }

    const newReviews = await this.databaseService.query(
      `INSERT INTO "Review" (id, rating, comment, "clientId", "serviceId", "businessId", timestamp) 
       VALUES ($1, $2, $3, $4, $5, $6, NOW()) 
       RETURNING *`,
      [
        (await import('uuid')).v4(),
        rating,
        comment || null,
        clientId,
        serviceId,
        service.businessId,
      ],
    );

    const review = newReviews[0];

    // Get related data
    const clients = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [review.clientId],
    );

    const servicesData = await this.databaseService.query(
      'SELECT * FROM "Service" WHERE id = $1',
      [review.serviceId],
    );

    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [review.businessId],
    );

    return {
      ...review,
      client: clients.length > 0 ? clients[0] : null,
      service: servicesData.length > 0 ? servicesData[0] : null,
      business: businesses.length > 0 ? businesses[0] : null,
    };
  }

  async findByBusiness(businessId: string) {
    const reviews = await this.databaseService.query(
      `SELECT r.*, 
              u.email as "clientEmail", u.name as "clientName",
              s.name as "serviceName"
       FROM "Review" r
       JOIN "User" u ON r."clientId" = u.id
       LEFT JOIN "Service" s ON r."serviceId" = s.id
       WHERE r."businessId" = $1
       ORDER BY r.timestamp DESC`,
      [businessId],
    );

    // Add related data
    const reviewsWithDetails = await Promise.all(
      reviews.map(async (review) => {
        return {
          ...review,
          client: {
            id: review.clientId,
            email: review.clientEmail,
            name: review.clientName,
          },
          service: review.serviceId
            ? {
                id: review.serviceId,
                name: review.serviceName,
              }
            : null,
        };
      }),
    );

    return reviewsWithDetails;
  }

  async findByService(serviceId: string) {
    const reviews = await this.databaseService.query(
      `SELECT r.*, 
              u.email as "clientEmail", u.name as "clientName",
              b.name as "businessName"
       FROM "Review" r
       JOIN "User" u ON r."clientId" = u.id
       JOIN "Business" b ON r."businessId" = b.id
       WHERE r."serviceId" = $1
       ORDER BY r.timestamp DESC`,
      [serviceId],
    );

    // Add related data
    const reviewsWithDetails = await Promise.all(
      reviews.map(async (review) => {
        return {
          ...review,
          client: {
            id: review.clientId,
            email: review.clientEmail,
            name: review.clientName,
          },
          business: {
            id: review.businessId,
            name: review.businessName,
          },
        };
      }),
    );

    return reviewsWithDetails;
  }

  async updateBusinessRating(businessId: string) {
    // Calculate average rating from reviews
    const reviews = await this.databaseService.query(
      'SELECT * FROM "Review" WHERE "businessId" = $1',
      [businessId],
    );

    if (reviews.length === 0) {
      const updatedBusinesses = await this.databaseService.query(
        'UPDATE "Business" SET rating = $1, "reviewCount" = $2, "updatedAt" = NOW() WHERE id = $3 RETURNING *',
        [0, 0, businessId],
      );

      return updatedBusinesses[0];
    }

    const totalRating = reviews.reduce((sum, review) => sum + review.rating, 0);
    const averageRating = totalRating / reviews.length;

    const updatedBusinesses = await this.databaseService.query(
      'UPDATE "Business" SET rating = $1, "reviewCount" = $2, "updatedAt" = NOW() WHERE id = $3 RETURNING *',
      [averageRating, reviews.length, businessId],
    );

    return updatedBusinesses[0];
  }

  async update(id: string, data: any) {
    const fields: string[] = [];
    const values: any[] = [];
    let index = 1;

    if (data.rating !== undefined) {
      fields.push(`rating = $${index++}`);
      values.push(data.rating);
    }

    if (data.comment !== undefined) {
      fields.push(`comment = $${index++}`);
      values.push(data.comment);
    }

    if (data.clientId !== undefined) {
      fields.push(`"clientId" = $${index++}`);
      values.push(data.clientId);
    }

    if (data.businessId !== undefined) {
      fields.push(`"businessId" = $${index++}`);
      values.push(data.businessId);
    }

    if (data.serviceId !== undefined) {
      fields.push(`"serviceId" = $${index++}`);
      values.push(data.serviceId || null);
    }

    if (fields.length === 0) {
      throw new Error('No fields to update');
    }

    values.push(id);
    const query = `UPDATE "Review" SET ${fields.join(', ')}, timestamp = NOW() WHERE id = $${index} RETURNING *`;
    const result = await this.databaseService.query(query, values);

    if (result.length === 0) {
      throw new NotFoundException('Review not found');
    }

    // Update business rating after review update
    await this.updateBusinessRating(result[0].businessId);

    return result[0];
  }

  async remove(id: string) {
    const result = await this.databaseService.query(
      'DELETE FROM "Review" WHERE id = $1 RETURNING *',
      [id],
    );

    if (result.length === 0) {
      throw new NotFoundException('Review not found');
    }

    // Update business rating after review deletion
    await this.updateBusinessRating(result[0].businessId);

    return { message: 'Review deleted successfully' };
  }
}

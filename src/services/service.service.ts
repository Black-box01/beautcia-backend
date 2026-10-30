import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';

@Injectable()
export class ServiceService {
  constructor(private readonly databaseService: DatabaseService) {}

  async create(businessId: string, createServiceDto: CreateServiceDto) {
    // Remove businessId from DTO if it exists and use the parameter instead
    const { businessId: dtoBusinessId, ...serviceData } = createServiceDto;

    const newServices = await this.databaseService.query(
      `INSERT INTO "Service" (id, name, description, category, price, duration, "imageUrl", "onSitePrice", "homeServicePrice", "businessId", "createdAt", "updatedAt") 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW()) 
       RETURNING *`,
      [
        (await import('uuid')).v4(),
        serviceData.name,
        serviceData.description || null,
        serviceData.category,
        serviceData.price,
        serviceData.duration || null,
        serviceData.imageUrl || null,
        serviceData.onSitePrice || null,
        serviceData.homeServicePrice || null,
        businessId,
      ],
    );

    const service = newServices[0];

    // Get business details
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [service.businessId],
    );

    return {
      ...service,
      business: businesses.length > 0 ? businesses[0] : null,
    };
  }

  /**
   * Batch-load businesses + bookings for a list of services in 2 queries
   * total. Each DatabaseService.query is a Neon HTTP round-trip, so the old
   * per-service fan-out (2N requests) dominated list latency. Response shape
   * is unchanged for consumers (admin services table only reads business.name).
   */
  private async enrichServicesWithDetails(services: any[]) {
    if (services.length === 0) return [];
  
    const businessIds = [...new Set(services.map((s) => s.businessId))];
    const serviceIds = services.map((s) => s.id);
  
    const [businesses, bookings] = await Promise.all([
      this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = ANY($1)',
        [businessIds],
      ),
      this.databaseService.query(
        'SELECT * FROM "Booking" WHERE "serviceId" = ANY($1)',
        [serviceIds],
      ),
    ]);
  
    const businessById = new Map(businesses.map((b) => [b.id, b]));
    const bookingsByService = new Map<string, any[]>();
    for (const booking of bookings) {
      const list = bookingsByService.get(booking.serviceId) || [];
      list.push(booking);
      bookingsByService.set(booking.serviceId, list);
    }
  
    return services.map((service) => ({
      ...service,
      business: businessById.get(service.businessId) || null,
      bookings: bookingsByService.get(service.id) || [],
    }));
  }
  
  async findAll() {
    const services = await this.databaseService.query(
      `SELECT s.*, b.name as "businessName" 
       FROM "Service" s 
       JOIN "Business" b ON s."businessId" = b.id`,
    );
  
    return this.enrichServicesWithDetails(services);
  }
  
  async findByBusiness(businessId: string) {
    const services = await this.databaseService.query(
      `SELECT s.*, b.name as "businessName"
       FROM "Service" s
       JOIN "Business" b ON s."businessId" = b.id
       WHERE s."businessId" = $1`,
      [businessId],
    );
  
    return this.enrichServicesWithDetails(services);
  }

  async findOne(id: string) {
    const services = await this.databaseService.query(
      `SELECT s.*, b.name as "businessName" 
       FROM "Service" s 
       JOIN "Business" b ON s."businessId" = b.id 
       WHERE s.id = $1`,
      [id],
    );

    if (services.length === 0) {
      throw new NotFoundException(`Service with ID ${id} not found`);
    }

    const service = services[0];

    // Get business details
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [service.businessId],
    );

    // Get bookings
    const bookings = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE "serviceId" = $1',
      [service.id],
    );

    return {
      ...service,
      business: businesses.length > 0 ? businesses[0] : null,
      bookings,
    };
  }

  async update(id: string, updateServiceDto: UpdateServiceDto) {
    try {
      // Build the update query dynamically based on provided fields
      const fields: string[] = [];
      const values: any[] = [];
      let index = 1;

      if (updateServiceDto.name !== undefined) {
        fields.push(`name = $${index++}`);
        values.push(updateServiceDto.name);
      }

      if (updateServiceDto.description !== undefined) {
        fields.push(`description = $${index++}`);
        values.push(updateServiceDto.description);
      }

      if (updateServiceDto.category !== undefined) {
        fields.push(`category = $${index++}`);
        values.push(updateServiceDto.category);
      }

      if (updateServiceDto.price !== undefined) {
        fields.push(`price = $${index++}`);
        values.push(updateServiceDto.price);
      }

      if (updateServiceDto.duration !== undefined) {
        fields.push(`duration = $${index++}`);
        values.push(updateServiceDto.duration);
      }

      if (updateServiceDto.imageUrl !== undefined) {
        fields.push(`"imageUrl" = $${index++}`);
        values.push(updateServiceDto.imageUrl);
      }

      if (updateServiceDto.onSitePrice !== undefined) {
        fields.push(`"onSitePrice" = $${index++}`);
        values.push(updateServiceDto.onSitePrice);
      }

      if (updateServiceDto.homeServicePrice !== undefined) {
        fields.push(`"homeServicePrice" = $${index++}`);
        values.push(updateServiceDto.homeServicePrice);
      }

      if ((updateServiceDto as any).businessId !== undefined) {
        fields.push(`"businessId" = $${index++}`);
        values.push((updateServiceDto as any).businessId);
      }

      if (fields.length === 0) {
        // If no fields to update, just fetch the service
        return await this.findOne(id);
      }

      values.push(id); // Add id for WHERE clause

      const query = `UPDATE "Service" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${index} RETURNING *`;
      const updatedServices = await this.databaseService.query(query, values);

      if (updatedServices.length === 0) {
        throw new NotFoundException(`Service with ID ${id} not found`);
      }

      const service = updatedServices[0];

      // Get business details
      const businesses = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [service.businessId],
      );

      return {
        ...service,
        business: businesses.length > 0 ? businesses[0] : null,
      };
    } catch (error) {
      throw new NotFoundException(`Service with ID ${id} not found`);
    }
  }

  async remove(id: string) {
    try {
      const deletedServices = await this.databaseService.query(
        'DELETE FROM "Service" WHERE id = $1 RETURNING *',
        [id],
      );

      if (deletedServices.length === 0) {
        throw new NotFoundException(`Service with ID ${id} not found`);
      }

      return deletedServices[0];
    } catch (error) {
      throw new NotFoundException(`Service with ID ${id} not found`);
    }
  }

  async searchByBusiness(businessId: string, query: string) {
    const services = await this.databaseService.query(
      `SELECT s.*, b.name as "businessName" 
       FROM "Service" s 
       JOIN "Business" b ON s."businessId" = b.id 
       WHERE s."businessId" = $1 
       AND (s.name ILIKE $2 OR s.description ILIKE $2 OR s.category ILIKE $2)`,
      [businessId, `%${query}%`],
    );

    // Add business details
    const servicesWithBusiness = await Promise.all(
      services.map(async (service) => {
        const businesses = await this.databaseService.query(
          'SELECT * FROM "Business" WHERE id = $1',
          [service.businessId],
        );

        return {
          ...service,
          business: businesses.length > 0 ? businesses[0] : null,
        };
      }),
    );

    return servicesWithBusiness;
  }

  async filterServices(options: {
    businessId?: string;
    category?: string;
    query?: string;
    minPrice?: number;
    maxPrice?: number;
    limit?: number;
    offset?: number;
  }) {
    const {
      businessId,
      category,
      query,
      minPrice,
      maxPrice,
      limit = 20,
      offset = 0,
    } = options;

    let sqlQuery = `SELECT s.*, b.name as "businessName" 
                    FROM "Service" s 
                    JOIN "Business" b ON s."businessId" = b.id`;
    const conditions: string[] = [];
    const values: any[] = [];
    let valueIndex = 1;

    // Business filter
    if (businessId) {
      conditions.push(`s."businessId" = $${valueIndex}`);
      values.push(businessId);
      valueIndex++;
    }

    // Category filter
    if (category) {
      conditions.push(`s.category ILIKE $${valueIndex}`);
      values.push(`%${category}%`);
      valueIndex++;
    }

    // Text search
    if (query) {
      conditions.push(
        `(s.name ILIKE $${valueIndex} OR s.description ILIKE $${valueIndex})`,
      );
      values.push(`%${query}%`);
      valueIndex++;
    }

    // Price range filters
    if (minPrice !== undefined) {
      conditions.push(`s.price >= $${valueIndex}`);
      values.push(minPrice);
      valueIndex++;
    }

    if (maxPrice !== undefined) {
      conditions.push(`s.price <= $${valueIndex}`);
      values.push(maxPrice);
      valueIndex++;
    }

    if (conditions.length > 0) {
      sqlQuery += ` WHERE ${conditions.join(' AND ')}`;
    }

    sqlQuery += ` ORDER BY s.price ASC LIMIT $${valueIndex} OFFSET $${valueIndex + 1}`;
    values.push(limit, offset);

    const services = await this.databaseService.query(sqlQuery, values);

    // Add business details
    const servicesWithBusiness = await Promise.all(
      services.map(async (service) => {
        const businesses = await this.databaseService.query(
          'SELECT * FROM "Business" WHERE id = $1',
          [service.businessId],
        );

        return {
          ...service,
          business: businesses.length > 0 ? businesses[0] : null,
        };
      }),
    );

    return servicesWithBusiness;
  }
}

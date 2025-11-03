import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';

@Injectable()
export class ServiceService {
  constructor(private readonly prisma: PrismaService) {}

  async create(businessId: string, createServiceDto: CreateServiceDto) {
    // Remove businessId from DTO if it exists and use the parameter instead
    const { businessId: dtoBusinessId, ...serviceData } = createServiceDto;
    
    return this.prisma.service.create({
      data: {
        ...serviceData,
        business: {
          connect: { id: businessId },
        },
      },
      include: {
        business: true,
      },
    });
  }

  async findAll() {
    return this.prisma.service.findMany({
      include: {
        business: true,
        bookings: true,
      },
    });
  }

  async findByBusiness(businessId: string) {
    return this.prisma.service.findMany({
      where: { businessId },
      include: {
        business: true,
        bookings: true,
      },
    });
  }

  async findOne(id: string) {
    const service = await this.prisma.service.findUnique({
      where: { id },
      include: {
        business: true,
        bookings: true,
      },
    });

    if (!service) {
      throw new NotFoundException(`Service with ID ${id} not found`);
    }

    return service;
  }

  async update(id: string, updateServiceDto: UpdateServiceDto) {
    try {
      const service = await this.prisma.service.update({
        where: { id },
        data: updateServiceDto,
        include: {
          business: true,
        },
      });

      return service;
    } catch (error) {
      throw new NotFoundException(`Service with ID ${id} not found`);
    }
  }

  async remove(id: string) {
    try {
      return await this.prisma.service.delete({
        where: { id },
      });
    } catch (error) {
      throw new NotFoundException(`Service with ID ${id} not found`);
    }
  }

  async searchByBusiness(businessId: string, query: string) {
    return this.prisma.service.findMany({
      where: {
        businessId,
        OR: [
          { name: { contains: query } },
          { description: { contains: query } },
          { category: { contains: query } },
        ],
      },
      include: {
        business: true,
      },
    });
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
    const { businessId, category, query, minPrice, maxPrice, limit = 20, offset = 0 } = options;

    const where: any = {};

    // Business filter
    if (businessId) {
      where.businessId = businessId;
    }

    // Build search conditions
    if (category || query || minPrice || maxPrice) {
      where.AND = [];

      // Category filter
      if (category) {
        where.AND.push({
          category: { contains: category },
        });
      }

      // Text search
      if (query) {
        where.AND.push({
          OR: [
            { name: { contains: query } },
            { description: { contains: query } },
          ],
        });
      }

      // Price range filters
      if (minPrice !== undefined || maxPrice !== undefined) {
        const priceCondition: any = {};
        if (minPrice !== undefined) priceCondition.gte = minPrice;
        if (maxPrice !== undefined) priceCondition.lte = maxPrice;
        where.AND.push({ price: priceCondition });
      }
    }

    return this.prisma.service.findMany({
      where,
      include: {
        business: true,
      },
      orderBy: {
        price: 'asc',
      },
      take: limit,
      skip: offset,
    });
  }
}
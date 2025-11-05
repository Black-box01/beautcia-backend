import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class BusinessService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const businesses = await this.prisma.business.findMany({
      include: {
        owner: true,
        services: true,
        staff: true,
        reviews: true,
      },
    });

    // Add balance to each business
    const businessesWithBalance = await Promise.all(
      businesses.map(async (business) => {
        const balance = await this.calculateBusinessBalance(business.id);
        return { ...business, balance };
      })
    );

    return businessesWithBalance;
  }

  async findOne(id: string) {
    const business = await this.prisma.business.findUnique({
      where: { id },
      include: {
        owner: true,
        services: true,
        staff: true,
        reviews: true,
      },
    });

    if (!business) {
      throw new NotFoundException(`Business with ID ${id} not found`);
    }

    // Calculate balance for the business
    const balance = await this.calculateBusinessBalance(business.id);
    return { ...business, balance };
  }

  async findByOwner(userId: string) {
    const business = await this.prisma.business.findUnique({
      where: { ownerId: userId },
      include: {
        owner: true,
        services: true,
        staff: true,
        reviews: true,
      },
    });

    // If business exists, calculate its balance
    if (business) {
      const balance = await this.calculateBusinessBalance(business.id);
      return { ...business, balance };
    }

    return business;
  }

  async search(query: string) {
    const businesses = await this.prisma.business.findMany({
      where: {
        OR: [
          { name: { contains: query } },
          { description: { contains: query } },
          { address: { contains: query } },
          { location: { contains: query } },
        ],
      },
      include: {
        owner: true,
        services: true,
        staff: true,
        reviews: true,
      },
    });

    // Add balance to each business
    const businessesWithBalance = await Promise.all(
      businesses.map(async (business) => {
        const balance = await this.calculateBusinessBalance(business.id);
        return { ...business, balance };
      })
    );

    return businessesWithBalance;
  }

  async filterAndSearch(options: {
    query?: string;
    category?: string;
    location?: string;
    minRating?: number;
    limit?: number;
    offset?: number;
  }) {
    const { query, category, location, minRating, limit = 20, offset = 0 } = options;

    const where: any = {};

    // Build search conditions
    if (query || category || location || minRating) {
      where.AND = [];

      // Text search
      if (query) {
        where.AND.push({
          OR: [
            { name: { contains: query } },
            { description: { contains: query } },
            { address: { contains: query } },
            { location: { contains: query } },
          ],
        });
      }

      // Location filter
      if (location) {
        where.AND.push({
          location: { contains: location },
        });
      }

      // Minimum rating filter
      if (minRating) {
        where.AND.push({
          rating: { gte: minRating },
        });
      }
    }

    const businesses = await this.prisma.business.findMany({
      where,
      include: {
        owner: true,
        services: true,
        staff: true,
        reviews: true,
      },
      orderBy: {
        rating: 'desc',
      },
      take: limit,
      skip: offset,
    });

    // Add balance to each business
    const businessesWithBalance = await Promise.all(
      businesses.map(async (business) => {
        const balance = await this.calculateBusinessBalance(business.id);
        return { ...business, balance };
      })
    );

    return businessesWithBalance;
  }

  async getTopRated(limit: number = 10) {
    const businesses = await this.prisma.business.findMany({
      orderBy: { rating: 'desc' },
      take: limit,
      include: {
        owner: true,
        services: true,
        staff: true,
        reviews: true,
      },
    });

    // Add balance to each business
    const businessesWithBalance = await Promise.all(
      businesses.map(async (business) => {
        const balance = await this.calculateBusinessBalance(business.id);
        return { ...business, balance };
      })
    );

    return businessesWithBalance;
  }

  async getByCategory(category: string, limit: number = 20) {
    const businesses = await this.prisma.business.findMany({
      where: {
        services: {
          some: {
            category: { contains: category },
          },
        },
      },
      include: {
        owner: true,
        services: true,
        staff: true,
        reviews: true,
      },
      take: limit,
    });

    // Add balance to each business
    const businessesWithBalance = await Promise.all(
      businesses.map(async (business) => {
        const balance = await this.calculateBusinessBalance(business.id);
        return { ...business, balance };
      })
    );

    return businessesWithBalance;
  }

  /**
   * Calculate business balance based on completed bookings
   */
  private async calculateBusinessBalance(businessId: string): Promise<number> {
    const completedBookings = await this.prisma.booking.findMany({
      where: {
        businessId: businessId,
        status: 'completed'
      },
      include: {
        service: true
      }
    });

    // Sum up the prices of all completed services
    const totalBalance = completedBookings.reduce((sum, booking) => {
      return sum + (booking.service?.price || 0);
    }, 0);

    return totalBalance;
  }

  async updateRating(businessId: string) {
    // Calculate average rating from reviews
    const reviews = await this.prisma.review.findMany({
      where: { businessId },
    });

    if (reviews.length === 0) {
      return this.prisma.business.update({
        where: { id: businessId },
        data: { rating: 0, reviewCount: 0 },
      });
    }

    const totalRating = reviews.reduce((sum, review) => sum + review.rating, 0);
    const averageRating = totalRating / reviews.length;

    return this.prisma.business.update({
      where: { id: businessId },
      data: { rating: averageRating, reviewCount: reviews.length },
    });
  }
}
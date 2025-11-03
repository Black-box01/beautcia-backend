import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  async createBusinessReview(clientId: string, businessId: string, rating: number, comment?: string) {
    // Check if client has booked with this business
    const booking = await this.prisma.booking.findFirst({
      where: {
        clientId,
        businessId,
        status: 'completed',
      },
    });

    if (!booking) {
      throw new Error('Client must have a completed booking with this business to leave a review');
    }

    const review = await this.prisma.review.create({
      data: {
        rating,
        comment,
        client: {
          connect: { id: clientId },
        },
        business: {
          connect: { id: businessId },
        },
      },
      include: {
        client: true,
        business: true,
      },
    });

    // Update business rating
    await this.updateBusinessRating(businessId);

    return review;
  }

  async createServiceReview(clientId: string, serviceId: string, rating: number, comment?: string) {
    // Check if client has booked this service
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
      include: { business: true },
    });

    if (!service) {
      throw new NotFoundException('Service not found');
    }

    const booking = await this.prisma.booking.findFirst({
      where: {
        clientId,
        serviceId,
        status: 'completed',
      },
    });

    if (!booking) {
      throw new Error('Client must have a completed booking for this service to leave a review');
    }

    const review = await this.prisma.review.create({
      data: {
        rating,
        comment,
        client: {
          connect: { id: clientId },
        },
        service: {
          connect: { id: serviceId },
        },
        business: {
          connect: { id: service.businessId },
        },
      },
      include: {
        client: true,
        service: true,
        business: true,
      },
    });

    return review;
  }

  async findByBusiness(businessId: string) {
    return this.prisma.review.findMany({
      where: { businessId },
      include: {
        client: true,
        service: true,
      },
      orderBy: {
        timestamp: 'desc',
      },
    });
  }

  async findByService(serviceId: string) {
    return this.prisma.review.findMany({
      where: { serviceId },
      include: {
        client: true,
        business: true,
      },
      orderBy: {
        timestamp: 'desc',
      },
    });
  }

  async updateBusinessRating(businessId: string) {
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
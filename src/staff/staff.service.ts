import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllByBusiness(businessId: string) {
    return this.prisma.staff.findMany({
      where: { businessId },
      include: {
        user: true,
        staffBookings: true,
      },
    });
  }

  async findOne(id: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id },
      include: {
        business: true,
        user: true,
        staffBookings: true,
      },
    });

    if (!staff) {
      throw new NotFoundException(`Staff with ID ${id} not found`);
    }

    return staff;
  }

  async findBusinessById(businessId: string) {
    return this.prisma.business.findUnique({
      where: { id: businessId },
    });
  }

  async findStaffWithBusiness(id: string) {
    return this.prisma.staff.findUnique({
      where: { id },
      include: { business: true },
    });
  }

  async create(businessId: string, data: any) {
    return this.prisma.staff.create({
      data: {
        ...data,
        business: {
          connect: { id: businessId },
        },
      },
      include: {
        business: true,
        user: true,
      },
    });
  }

  async update(id: string, data: any) {
    try {
      const staff = await this.prisma.staff.update({
        where: { id },
        data,
        include: {
          business: true,
          user: true,
        },
      });

      return staff;
    } catch (error) {
      throw new NotFoundException(`Staff with ID ${id} not found`);
    }
  }

  async remove(id: string) {
    try {
      return await this.prisma.staff.delete({
        where: { id },
      });
    } catch (error) {
      throw new NotFoundException(`Staff with ID ${id} not found`);
    }
  }

  async assignToUser(staffId: string, userId: string) {
    try {
      const staff = await this.prisma.staff.update({
        where: { id: staffId },
        data: {
          user: {
            connect: { id: userId },
          },
        },
        include: {
          business: true,
          user: true,
        },
      });

      // Also update user role to staff
      await this.prisma.user.update({
        where: { id: userId },
        data: { role: 'staff' },
      });

      return staff;
    } catch (error) {
      throw new NotFoundException(`Staff with ID ${staffId} not found`);
    }
  }

  async updateRating(staffId: string) {
    // Calculate average rating from bookings
    const bookings = await this.prisma.booking.findMany({
      where: { 
        staffId,
        status: 'completed',
      },
    });

    if (bookings.length === 0) {
      return this.prisma.staff.update({
        where: { id: staffId },
        data: { rating: 0, reviewCount: 0 },
      });
    }

    // For now, we'll use a simple rating system
    // In a real application, you might have a separate Review model for staff
    const totalRating = bookings.length * 5; // Assuming 5-star rating for completed bookings
    const averageRating = totalRating / bookings.length;

    return this.prisma.staff.update({
      where: { id: staffId },
      data: { rating: averageRating, reviewCount: bookings.length },
    });
  }
}
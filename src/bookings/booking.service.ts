import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';

@Injectable()
export class BookingService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, createBookingDto: CreateBookingDto) {
    // First, get the service to find the business
    const service = await this.prisma.service.findUnique({
      where: { id: createBookingDto.serviceId },
      include: { business: true },
    });

    if (!service) {
      throw new NotFoundException('Service not found');
    }

    // If staff is specified, verify they belong to the business
    if (createBookingDto.staffId) {
      const staff = await this.prisma.staff.findUnique({
        where: { id: createBookingDto.staffId },
      });

      if (!staff || staff.businessId !== service.businessId) {
        throw new BadRequestException('Staff does not belong to the business');
      }
    }

    return this.prisma.booking.create({
      data: {
        date: new Date(createBookingDto.date),
        notes: createBookingDto.notes,
        client: {
          connect: { id: userId },
        },
        service: {
          connect: { id: createBookingDto.serviceId },
        },
        business: {
          connect: { id: service.businessId },
        },
        ...(createBookingDto.staffId && {
          staff: {
            connect: { id: createBookingDto.staffId },
          },
        }),
      },
      include: {
        client: true,
        service: true,
        business: true,
        staff: true,
      },
    });
  }

  async findAllForClient(userId: string) {
    return this.prisma.booking.findMany({
      where: {
        clientId: userId,
      },
      include: {
        service: true,
        business: true,
        staff: true,
      },
      orderBy: {
        date: 'asc',
      },
    });
  }

  async findAllForBusiness(businessId: string) {
    return this.prisma.booking.findMany({
      where: {
        businessId,
      },
      include: {
        client: true,
        service: true,
        staff: true,
      },
      orderBy: {
        date: 'asc',
      },
    });
  }

  async findAllForStaff(staffId: string) {
    return this.prisma.booking.findMany({
      where: {
        staffId,
      },
      include: {
        client: true,
        service: true,
        business: true,
      },
      orderBy: {
        date: 'asc',
      },
    });
  }

  async findOne(id: string, userId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: {
        id,
      },
      include: {
        client: true,
        service: true,
        business: true,
        staff: true,
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    // Check if user has permission to view this booking
    if (booking.clientId !== userId && booking.businessId !== userId) {
      // Check if user is the staff member
      if (booking.staffId && booking.staffId !== userId) {
        throw new BadRequestException('Unauthorized to view this booking');
      }
    }

    return booking;
  }

  async update(id: string, userId: string, updateBookingDto: UpdateBookingDto) {
    // First, get the booking to check permissions
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    // Only business owner can update the booking
    if (booking.business.ownerId !== userId) {
      throw new BadRequestException('Unauthorized to update this booking');
    }

    // If staff is being updated, verify they belong to the business
    if (updateBookingDto.staffId) {
      const staff = await this.prisma.staff.findUnique({
        where: { id: updateBookingDto.staffId },
      });

      if (!staff || staff.businessId !== booking.businessId) {
        throw new BadRequestException('Staff does not belong to the business');
      }
    }

    try {
      const updateData: any = {
        ...updateBookingDto,
      };

      if (updateBookingDto.date) {
        updateData.date = new Date(updateBookingDto.date);
      }

      if (updateBookingDto.staffId !== undefined) {
        if (updateBookingDto.staffId === null) {
          updateData.staff = {
            disconnect: true,
          };
        } else {
          updateData.staff = {
            connect: { id: updateBookingDto.staffId },
          };
        }
      }

      const updatedBooking = await this.prisma.booking.update({
        where: { id },
        data: updateData,
        include: {
          client: true,
          service: true,
          business: true,
          staff: true,
        },
      });

      return updatedBooking;
    } catch (error) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
  }

  async updateStatus(id: string, userId: string, status: string) {
    // First, get the booking to check permissions
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: { business: true, client: true, staff: true },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    // Check if user has permission to update status
    const isBusinessOwner = booking.business.ownerId === userId;
    const isClient = booking.clientId === userId;
    const isStaff = booking.staffId === userId;

    if (!isBusinessOwner && !isClient && !isStaff) {
      throw new BadRequestException('Unauthorized to update this booking status');
    }

    try {
      const updatedBooking = await this.prisma.booking.update({
        where: { id },
        data: { status },
        include: {
          client: true,
          service: true,
          business: true,
          staff: true,
        },
      });

      return updatedBooking;
    } catch (error) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
  }

  async remove(id: string, userId: string) {
    // First, get the booking to check permissions
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    // Only business owner can delete the booking
    if (booking.business.ownerId !== userId) {
      throw new BadRequestException('Unauthorized to delete this booking');
    }

    try {
      return await this.prisma.booking.delete({
        where: { id },
      });
    } catch (error) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
  }
}
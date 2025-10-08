import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';

@Injectable()
export class BookingService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, createBookingDto: CreateBookingDto) {
    return this.prisma.booking.create({
      data: {
        ...createBookingDto,
        userId,
      },
    });
  }

  async findAll(userId: string) {
    return this.prisma.booking.findMany({
      where: {
        userId,
      },
      include: {
        service: true,
      },
    });
  }

  async findOne(id: string, userId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: {
        id,
        userId,
      },
      include: {
        service: true,
        user: true,
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    return booking;
  }

  async update(id: string, userId: string, updateBookingDto: UpdateBookingDto) {
    try {
      const booking = await this.prisma.booking.update({
        where: {
          id,
          userId,
        },
        data: updateBookingDto,
      });

      return booking;
    } catch (error) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
  }

  async remove(id: string, userId: string) {
    try {
      return await this.prisma.booking.delete({
        where: {
          id,
          userId,
        },
      });
    } catch (error) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
  }
}
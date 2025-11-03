import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateBusinessProfileDto } from './dto/update-business-profile.dto';

@Injectable()
export class UserService {
  constructor(private readonly prisma: PrismaService) {}

  async findOneByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  async findOneById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: {
        business: true,
        staffProfile: true,
      },
    });
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data,
      include: {
        business: true,
        staffProfile: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      business: user.business,
      staffProfile: user.staffProfile,
    };
  }

  async updateBusinessProfile(userId: string, data: UpdateBusinessProfileDto) {
    // First, check if user has a business
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { business: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.business) {
      throw new NotFoundException('Business profile not found for this user');
    }

    // Update business profile
    const business = await this.prisma.business.update({
      where: { id: user.business.id },
      data: {
        name: data.businessName || user.business.name,
        description: data.description,
        address: data.address,
        phone: data.phone,
        email: data.businessEmail,
        website: data.website,
        openingHours: data.openingHours,
        location: data.location,
      },
    });

    return business;
  }

  async createBusinessProfile(userId: string, data: UpdateBusinessProfileDto) {
    // Check if user already has a business
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { business: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.business) {
      throw new Error('User already has a business profile');
    }

    // Update user role to business
    await this.prisma.user.update({
      where: { id: userId },
      data: { role: 'business' },
    });

    // Create business profile
    const business = await this.prisma.business.create({
      data: {
        name: data.businessName || user.name,
        description: data.description,
        address: data.address,
        phone: data.phone,
        email: data.businessEmail || user.email,
        website: data.website,
        openingHours: data.openingHours,
        location: data.location,
        owner: {
          connect: { id: userId },
        },
      },
    });

    return business;
  }
}
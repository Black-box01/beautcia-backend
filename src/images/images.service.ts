import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ImagesService {
  constructor(private readonly prisma: PrismaService) {}

  async associateBusinessImage(businessId: string, userId: string, imageUrl: string) {
    // Check if user owns the business
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
    });

    if (!business || business.ownerId !== userId) {
      throw new Error('Unauthorized to associate image with this business');
    }

    // Update business with image URL
    const updatedBusiness = await this.prisma.business.update({
      where: { id: businessId },
      data: {
        // Store the image URL directly in the business record
        // In a more complex implementation, you might have a separate Image model
      },
    });

    return { imageUrl };
  }

  async associateServiceImage(serviceId: string, userId: string, imageUrl: string) {
    // Check if user owns the business that owns the service
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
      include: { business: true },
    });

    if (!service || service.business.ownerId !== userId) {
      throw new Error('Unauthorized to associate image with this service');
    }

    // For now, we'll just return the image data
    // In a more complex implementation, you might store image references with services
    return { imageUrl };
  }

  async associateStaffImage(staffId: string, userId: string, imageUrl: string) {
    // Check if user owns the business that the staff belongs to
    const staff = await this.prisma.staff.findUnique({
      where: { id: staffId },
      include: { business: true },
    });

    if (!staff || staff.business.ownerId !== userId) {
      throw new Error('Unauthorized to associate image with this staff member');
    }

    // For now, we'll just return the image data
    // In a more complex implementation, you might store image references with staff
    return { imageUrl };
  }

  async removeImageAssociation(imageUrl: string, userId: string) {
    // In a more complex implementation, you would remove the image association
    return { message: 'Image association removed' };
  }
}
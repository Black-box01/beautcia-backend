import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class ImagesService {
  constructor(private readonly databaseService: DatabaseService) {}

  async associateBusinessImage(
    businessId: string,
    userId: string,
    imageUrl: string,
  ) {
    // Check if user owns the business
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [businessId],
    );

    if (businesses.length === 0) {
      throw new Error('Business not found');
    }

    const business = businesses[0];

    if (business.ownerId !== userId) {
      throw new Error('Unauthorized to associate image with this business');
    }

    // For now, we'll just return the image data
    // In a more complex implementation, you might store image references with businesses
    return { imageUrl };
  }

  async associateServiceImage(
    serviceId: string,
    userId: string,
    imageUrl: string,
  ) {
    // Check if user owns the business that owns the service
    const services = await this.databaseService.query(
      `SELECT s.*, b."ownerId" as "businessOwnerId"
       FROM "Service" s
       JOIN "Business" b ON s."businessId" = b.id
       WHERE s.id = $1`,
      [serviceId],
    );

    if (services.length === 0) {
      throw new Error('Service not found');
    }

    const service = services[0];

    if (service.businessOwnerId !== userId) {
      throw new Error('Unauthorized to associate image with this service');
    }

    // For now, we'll just return the image data
    // In a more complex implementation, you might store image references with services
    return { imageUrl };
  }

  async associateStaffImage(staffId: string, userId: string, imageUrl: string) {
    // Check if user owns the business that the staff belongs to
    const staff = await this.databaseService.query(
      `SELECT s.*, b."ownerId" as "businessOwnerId"
       FROM "Staff" s
       JOIN "Business" b ON s."businessId" = b.id
       WHERE s.id = $1`,
      [staffId],
    );

    if (staff.length === 0) {
      throw new Error('Staff member not found');
    }

    const staffMember = staff[0];

    if (staffMember.businessOwnerId !== userId) {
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

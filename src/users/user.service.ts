import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateBusinessProfileDto } from './dto/update-business-profile.dto';
import { UpdateColumnDto } from './dto/update-column.dto';

@Injectable()
export class UserService {
  constructor(private readonly databaseService: DatabaseService) {}

  async findOneByEmail(email: string) {
    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE email = $1',
      [email]
    );
    
    if (users.length === 0) {
      return null;
    }
    
    const user = users[0];
    
    // Also fetch related business and staff profile
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [user.id]
    );
    
    const staffProfiles = await this.databaseService.query(
      'SELECT * FROM "Staff" WHERE "userId" = $1',
      [user.id]
    );
    
    return {
      ...user,
      business: businesses.length > 0 ? businesses[0] : null,
      staffProfile: staffProfiles.length > 0 ? staffProfiles[0] : null,
    };
  }

  async findOneById(id: string) {
    // Validate that id is a valid UUID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('userId must be a valid UUID');
    }
    
    // Additional UUID format validation
    const userIdRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!userIdRegex.test(id)) {
      throw new Error('userId must be a valid UUID');
    }
    
    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [id]
    );
    
    if (users.length === 0) {
      return null;
    }
    
    const user = users[0];
    
    // Also fetch related business and staff profile
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [user.id]
    );
    
    const staffProfiles = await this.databaseService.query(
      'SELECT * FROM "Staff" WHERE "userId" = $1',
      [user.id]
    );
    
    return {
      ...user,
      business: businesses.length > 0 ? businesses[0] : null,
      staffProfile: staffProfiles.length > 0 ? staffProfiles[0] : null,
    };
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    // Validate that userId is a valid UUID
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId must be a valid UUID');
    }
    
    // Additional UUID format validation
    const userIdRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!userIdRegex.test(userId)) {
      throw new Error('userId must be a valid UUID');
    }
    
    // Build the update query dynamically based on provided fields
    const fields: string[] = [];
    const values: any[] = [];
    let index = 1;
    
    if (data.name !== undefined) {
      fields.push(`name = $${index++}`);
      values.push(data.name);
    }
    
    if (data.email !== undefined) {
      fields.push(`email = $${index++}`);
      values.push(data.email);
    }
    
    if (data.profileImageUrl !== undefined) {
      fields.push(`"profileImageUrl" = $${index++}`);
      values.push(data.profileImageUrl);
    }
    
    if (fields.length === 0) {
      throw new Error('No fields to update');
    }
    
    values.push(userId); // Add userId for WHERE clause
    
    const query = `UPDATE "User" SET ${fields.join(', ')}, updatedAt = NOW() WHERE id = $${index} RETURNING *`;
    const users = await this.databaseService.query(query, values);

    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }

    const user = users[0];
    
    // Also fetch related business and staff profile
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [user.id]
    );
    
    const staffProfiles = await this.databaseService.query(
      'SELECT * FROM "Staff" WHERE "userId" = $1',
      [user.id]
    );
    
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      profileImageUrl: user.profileImageUrl,
      business: businesses.length > 0 ? businesses[0] : null,
      staffProfile: staffProfiles.length > 0 ? staffProfiles[0] : null,
    };
  }

  /**
   * Update any column in the User table
   * @param userId - The ID of the user to update
   * @param data - Object containing the columns to update and their new values
   * @returns The updated user object
   */
  async updateUserColumn(userId: string, data: UpdateColumnDto) {
    // Define allowed columns that can be updated (matching the actual database column names)
    const allowedColumns = [
      'name', 'email', 'password', 'role', 'isEmailVerified'
    ];
    
    // Filter out any fields that are not allowed to be updated
    const updateData: Partial<UpdateColumnDto> = {};
    for (const [key, value] of Object.entries(data)) {
      if (allowedColumns.includes(key)) {
        updateData[key] = value;
      }
    }
    
    // Check if there's anything to update
    const keys = Object.keys(updateData);
    if (keys.length === 0) {
      throw new Error('No valid fields to update');
    }
    
    // Build the update query dynamically
    const fields: string[] = [];
    const values: any[] = [];
    let index = 1;
    
    // Handle password hashing if password is being updated
    if (updateData.password) {
      const bcrypt = require('bcrypt');
      updateData.password = await bcrypt.hash(updateData.password, 10);
    }
    
    for (const [key, value] of Object.entries(updateData)) {
      fields.push(`"${key}" = $${index++}`);
      values.push(value);
    }
    
    values.push(userId); // Add userId for WHERE clause
    
    const query = `UPDATE "User" SET ${fields.join(', ')}, updatedAt = NOW() WHERE id = $${index} RETURNING *`;
    const users = await this.databaseService.query(query, values);

    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }

    const user = users[0];
    
    // Also fetch related business and staff profile
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [user.id]
    );
    
    const staffProfiles = await this.databaseService.query(
      'SELECT * FROM "Staff" WHERE "userId" = $1',
      [user.id]
    );
    
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isEmailVerified: user.isEmailVerified,
      business: businesses.length > 0 ? businesses[0] : null,
      staffProfile: staffProfiles.length > 0 ? staffProfiles[0] : null,
    };
  }

  async updateBusinessProfile(userId: string, data: UpdateBusinessProfileDto) {
    console.log('Updating business profile for user:', userId);
    console.log('Update data received:', data);
    
    // Validate that userId is a valid UUID
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId must be a valid UUID');
    }
    
    // Additional UUID format validation
    const userIdRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!userIdRegex.test(userId)) {
      throw new Error('userId must be a valid UUID');
    }
    
    // First, check if user has a business
    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [userId]
    );

    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }

    const user = users[0];
    
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [user.id]
    );

    if (businesses.length === 0) {
      throw new NotFoundException('Business profile not found for this user');
    }

    const business = businesses[0];
    
    // Validate that businessId is a valid UUID
    if (!business.id || typeof business.id !== 'string' || business.id.length === 0) {
      throw new Error('businessId must be a valid UUID');
    }
    
    // Additional UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(business.id)) {
      throw new Error('businessId must be a valid UUID');
    }
    
    // Build the update query dynamically based on provided fields
    const fields: string[] = [];
    const values: any[] = [];
    let index = 1;
    
    if (data.businessName !== undefined) {
      fields.push(`name = $${index++}`);
      values.push(data.businessName);
    }
    
    if (data.description !== undefined) {
      fields.push(`description = $${index++}`);
      values.push(data.description);
    }
    
    if (data.address !== undefined) {
      fields.push(`address = $${index++}`);
      values.push(data.address);
    }
    
    if (data.phone !== undefined) {
      fields.push(`phone = $${index++}`);
      values.push(data.phone);
    }
    
    if (data.businessEmail !== undefined) {
      fields.push(`email = $${index++}`);
      values.push(data.businessEmail);
    }
    
    if (data.website !== undefined) {
      fields.push(`website = $${index++}`);
      values.push(data.website);
    }
    
    if (data.openingHours !== undefined) {
      fields.push(`"openingHours" = $${index++}`);
      values.push(data.openingHours);
    }
    
    if (data.location !== undefined) {
      fields.push(`location = $${index++}`);
      values.push(data.location);
    }
    
    if (data.profileImageUrl !== undefined) {
      fields.push(`"profileImageUrl" = $${index++}`);
      values.push(data.profileImageUrl);
    }
    
    if (data.workHours !== undefined) {
      fields.push(`"workHours" = $${index++}`);
      values.push(data.workHours);
    }
    
    if (data.serviceLocation !== undefined) {
      console.log('Adding serviceLocation to update query:', data.serviceLocation);
      // Validate that serviceLocation is one of the allowed values
      const allowedServiceLocations = ['Both', 'Home Service', 'In Store/Site'];
      if (data.serviceLocation && !allowedServiceLocations.includes(data.serviceLocation)) {
        console.warn('Invalid serviceLocation value:', data.serviceLocation);
        // Don't add invalid values to the update
      } else {
        fields.push(`"serviceLocation" = $${index++}`);
        values.push(data.serviceLocation);
      }
    }
    
    if (data.idType !== undefined) {
      fields.push(`"idType" = $${index++}`);
      values.push(data.idType);
    }
    
    if (data.idFrontUrl !== undefined) {
      fields.push(`"idFrontUrl" = $${index++}`);
      values.push(data.idFrontUrl);
    }
    
    if (data.idBackUrl !== undefined) {
      fields.push(`"idBackUrl" = $${index++}`);
      values.push(data.idBackUrl);
    }
    
    // Handle bank details fields
    if (data.accountName !== undefined) {
      fields.push(`"accountName" = $${index++}`);
      values.push(data.accountName);
    }
    
    if (data.accountNumber !== undefined) {
      fields.push(`"accountNumber" = $${index++}`);
      values.push(data.accountNumber);
    }
    
    if (data.bankName !== undefined) {
      fields.push(`"bankName" = $${index++}`);
      values.push(data.bankName);
    }
    
    // Handle gallery images field
    if (data.galleryImages !== undefined) {
      fields.push(`"galleryImages" = $${index++}`);
      // Convert array to JSON string for storage
      values.push(JSON.stringify(data.galleryImages));
    }
    
    if (fields.length === 0) {
      return business;
    }
    
    values.push(business.id); // Add businessId for WHERE clause
    
    const query = `UPDATE "Business" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${index} RETURNING *`;
    console.log('Executing update query:', query);
    console.log('With values:', values);
    
    const updatedBusinesses = await this.databaseService.query(query, values);
    
    if (updatedBusinesses.length === 0) {
      throw new NotFoundException('Failed to update business profile');
    }

    console.log('Business updated successfully:', updatedBusinesses[0]);
    return updatedBusinesses[0];
  }

  async createBusinessProfile(userId: string, data: UpdateBusinessProfileDto) {
    console.log('Creating business profile for user:', userId);
    console.log('Create data received:', data);
    
    // Validate that userId is a valid UUID
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId must be a valid UUID');
    }
    
    // Additional UUID format validation
    const userIdRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!userIdRegex.test(userId)) {
      throw new Error('userId must be a valid UUID');
    }
    
    // Check if user already has a business
    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [userId]
    );

    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }

    const user = users[0];
    
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [user.id]
    );

    if (businesses.length > 0) {
      throw new Error('User already has a business profile');
    }

    // Update user role to business
    await this.databaseService.query(
      'UPDATE "User" SET role = $1, "updatedAt" = NOW() WHERE id = $2',
      ['business', userId]
    );

    // Validate serviceLocation if provided
    let serviceLocation = data.serviceLocation;
    if (serviceLocation) {
      const allowedServiceLocations = ['Both', 'Home Service', 'In Store/Site'];
      if (!allowedServiceLocations.includes(serviceLocation)) {
        console.warn('Invalid serviceLocation value for create:', serviceLocation);
        serviceLocation = undefined; // Set to undefined if invalid
      }
    }

    // Generate a new UUID for the business
    const uuid = (await import('uuid')).v4();
    
    // Validate that the generated UUID is valid
    const businessIdRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!businessIdRegex.test(uuid)) {
      throw new Error('Failed to generate a valid business ID');
    }
    
    // Create business profile
    const newBusinesses = await this.databaseService.query(
      `INSERT INTO "Business" (id, name, description, address, phone, email, website, "openingHours", location, "profileImageUrl", "serviceLocation", "ownerId", "createdAt", "updatedAt") 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW()) 
       RETURNING *`,
      [
        uuid,
        data.businessName || user.name,
        data.description || null,
        data.address || null,
        data.phone || null,
        data.businessEmail || user.email,
        data.website || null,
        data.openingHours || null,
        data.location || null,
        data.profileImageUrl || null,
        serviceLocation || null,
        userId
      ]
    );

    return newBusinesses[0];
  }
}
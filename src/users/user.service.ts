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
      [email],
    );

    if (users.length === 0) {
      return null;
    }

    const user = users[0];

    // Also fetch related business and staff profile
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [user.id],
    );

    const staffProfiles = await this.databaseService.query(
      'SELECT * FROM "Staff" WHERE "userId" = $1',
      [user.id],
    );

    return {
      ...user,
      business: businesses.length > 0 ? businesses[0] : null,
      staffProfile: staffProfiles.length > 0 ? staffProfiles[0] : null,
    };
  }

  async findOneById(id: string) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('userId is required');
    }

    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [id],
    );

    if (users.length === 0) {
      return null;
    }

    const user = users[0];

    // Also fetch related business and staff profile
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [user.id],
    );

    const staffProfiles = await this.databaseService.query(
      'SELECT * FROM "Staff" WHERE "userId" = $1',
      [user.id],
    );

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      balance: user.balance, // Add balance field
      profileImageUrl: user.profileImageUrl,
      address: user.address,
      state: user.state,
      city: user.city,
      phoneNumber: user.phoneNumber,
      referralCode: user.referralCode,
      referredBy: user.referredBy,
      business: businesses.length > 0 ? businesses[0] : null,
      staffProfile: staffProfiles.length > 0 ? staffProfiles[0] : null,
    };
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    // Less strict validation - just check that we have an ID
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId is required');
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

    if (data.address !== undefined) {
      fields.push(`address = $${index++}`);
      values.push(data.address);
    }

    if (data.phoneNumber !== undefined) {
      fields.push(`"phoneNumber" = $${index++}`);
      values.push(data.phoneNumber);
    }

    if (data.state !== undefined) {
      fields.push(`"state" = $${index++}`);
      values.push(data.state);
    }

    if (data.city !== undefined) {
      fields.push(`"city" = $${index++}`);
      values.push(data.city);
    }

    if (fields.length === 0) {
      throw new Error('No fields to update');
    }

    values.push(userId); // Add userId for WHERE clause

    const query = `UPDATE "User" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${index} RETURNING *`;
    const users = await this.databaseService.query(query, values);

    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }

    const user = users[0];

    // Also fetch related business and staff profile
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [user.id],
    );

    const staffProfiles = await this.databaseService.query(
      'SELECT * FROM "Staff" WHERE "userId" = $1',
      [user.id],
    );

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      balance: user.balance,
      profileImageUrl: user.profileImageUrl,
      address: user.address,
      state: user.state,
      city: user.city,
      phoneNumber: user.phoneNumber,
      referralCode: user.referralCode,
      referredBy: user.referredBy,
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
      'name',
      'email',
      'password',
      'role',
      'isEmailVerified',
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

    const query = `UPDATE "User" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${index} RETURNING *`;
    const users = await this.databaseService.query(query, values);

    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }

    return users[0];
  }

  async createBusinessProfile(userId: string, data: UpdateBusinessProfileDto) {
    // Less strict validation - just check that we have an ID
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId is required');
    }

    // Check if user already has a business
    const existingBusinesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [userId],
    );

    if (existingBusinesses.length > 0) {
      throw new Error('User already has a business profile');
    }

    // Validate required fields
    if (data.businessName === undefined || data.businessName.trim() === '') {
      throw new Error('Business name is required');
    }

    // Build the insert query dynamically based on provided fields
    const fields: string[] = ['"ownerId"', 'name'];
    const values: any[] = [userId, data.businessName];
    let index = 3; // Start from 3 since ownerId and name are already $1 and $2

    if (data.description !== undefined) {
      fields.push(`description`);
      values.push(data.description);
      index++;
    }

    if (data.address !== undefined) {
      fields.push(`address`);
      values.push(data.address);
      index++;
    }

    if (data.phone !== undefined) {
      fields.push(`"phone"`);
      values.push(data.phone);
      index++;
    }

    if (data.businessEmail !== undefined) {
      fields.push(`email`);
      values.push(data.businessEmail);
      index++;
    }

    if (data.website !== undefined) {
      fields.push(`website`);
      values.push(data.website);
      index++;
    }

    if (data.profileImageUrl !== undefined) {
      fields.push(`"profileImageUrl"`);
      values.push(data.profileImageUrl);
      index++;
    }

    if (data.bankName !== undefined) {
      fields.push(`"bankName"`);
      values.push(data.bankName);
      index++;
    }

    if (data.accountNumber !== undefined) {
      fields.push(`"accountNumber"`);
      values.push(data.accountNumber);
      index++;
    }

    if (data.accountName !== undefined) {
      fields.push(`"accountName"`);
      values.push(data.accountName);
      index++;
    }

    // Add other optional fields
    if (data.openingHours !== undefined) {
      fields.push(`"openingHours"`);
      values.push(data.openingHours);
      index++;
    }

    if (data.location !== undefined) {
      fields.push(`location`);
      values.push(data.location);
      index++;
    }

    if (data.serviceLocation !== undefined) {
      fields.push(`"serviceLocation"`);
      values.push(data.serviceLocation);
      index++;
    }

    if (data.idType !== undefined) {
      fields.push(`"idType"`);
      values.push(data.idType);
      index++;
    }

    if (data.idFrontUrl !== undefined) {
      fields.push(`"idFrontUrl"`);
      values.push(data.idFrontUrl);
      index++;
    }

    if (data.idBackUrl !== undefined) {
      fields.push(`"idBackUrl"`);
      values.push(data.idBackUrl);
      index++;
    }

    if (data.facialVerificationUrl !== undefined) {
      fields.push(`"facialVerificationUrl"`);
      values.push(data.facialVerificationUrl);
      index++;
    }

    if (data.workHours !== undefined) {
      fields.push(`"workHours"`);
      values.push(data.workHours);
      index++;
    }

    if (data.galleryImages !== undefined) {
      fields.push(`"galleryImages"`);
      values.push(JSON.stringify(data.galleryImages));
      index++;
    }

    const query = `INSERT INTO "Business" (${fields.join(', ')}) VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`;
    const businesses = await this.databaseService.query(query, values);

    if (businesses.length === 0) {
      throw new NotFoundException('Failed to create business profile');
    }

    return businesses[0];
  }

  async updateBusinessProfile(userId: string, data: UpdateBusinessProfileDto) {
    // Less strict validation - just check that we have an ID
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId is required');
    }

    console.log(
      'UserService: Attempting to update business profile for user:',
      userId,
    );
    console.log('UserService: Update data received:', data);

    // Check if user has a business
    const existingBusinesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE "ownerId" = $1',
      [userId],
    );

    console.log(
      'UserService: Found existing businesses:',
      existingBusinesses.length,
    );

    if (existingBusinesses.length === 0) {
      console.log('UserService: No existing business found, creating new one');
      // Create business profile if it doesn't exist
      return this.createBusinessProfile(userId, data);
    }

    const businessId = existingBusinesses[0].id;
    console.log('UserService: Found business ID:', businessId);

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
      fields.push(`"phone" = $${index++}`);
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

    if (data.profileImageUrl !== undefined) {
      console.log(
        'UserService: Adding profile image URL to update:',
        data.profileImageUrl,
      );
      fields.push(`"profileImageUrl" = $${index++}`);
      values.push(data.profileImageUrl);
    }

    if (data.bankName !== undefined) {
      fields.push(`"bankName" = $${index++}`);
      values.push(data.bankName);
    }

    if (data.accountNumber !== undefined) {
      fields.push(`"accountNumber" = $${index++}`);
      values.push(data.accountNumber);
    }

    if (data.accountName !== undefined) {
      fields.push(`"accountName" = $${index++}`);
      values.push(data.accountName);
    }

    // Add other optional fields
    if (data.openingHours !== undefined) {
      fields.push(`"openingHours" = $${index++}`);
      values.push(data.openingHours);
    }

    if (data.location !== undefined) {
      fields.push(`location = $${index++}`);
      values.push(data.location);
    }

    if (data.serviceLocation !== undefined) {
      fields.push(`"serviceLocation" = $${index++}`);
      values.push(data.serviceLocation);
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

    if (data.facialVerificationUrl !== undefined) {
      fields.push(`"facialVerificationUrl" = $${index++}`);
      values.push(data.facialVerificationUrl);
    }

    if (data.workHours !== undefined) {
      fields.push(`"workHours" = $${index++}`);
      values.push(data.workHours);
    }

    if (data.galleryImages !== undefined) {
      fields.push(`"galleryImages" = $${index++}`);
      values.push(JSON.stringify(data.galleryImages));
    }

    if (fields.length === 0) {
      console.log('UserService: No fields to update');
      throw new Error('No fields to update');
    }

    console.log('UserService: Update query fields:', fields);
    console.log('UserService: Update query values:', values);

    values.push(businessId); // Add businessId for WHERE clause

    const query = `UPDATE "Business" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${index} RETURNING *`;
    console.log('UserService: Executing update query:', query);

    const businesses = await this.databaseService.query(query, values);

    console.log('UserService: Update query result:', businesses);

    if (businesses.length === 0) {
      console.log('UserService: No businesses returned from update');
      throw new NotFoundException('Business not found');
    }

    console.log('UserService: Returning updated business:', businesses[0]);
    return businesses[0];
  }

  // New method to save push token for a user
  async savePushToken(userId: string, pushToken: string) {
    // Less strict validation - just check that we have an ID
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId is required');
    }

    // Update the user's push token
    const query = `UPDATE "User" SET "pushToken" = $1, "updatedAt" = NOW() WHERE id = $2 RETURNING *`;
    const users = await this.databaseService.query(query, [pushToken, userId]);

    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }

    return {
      success: true,
      message: 'Push token saved successfully',
      user: users[0],
    };
  }

  // New method to delete a user account
  async deleteAccount(userId: string) {
    // Less strict validation - just check that we have an ID
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId is required');
    }

    try {
      // First, delete related business data if exists
      await this.databaseService.query(
        'DELETE FROM "Business" WHERE "ownerId" = $1',
        [userId],
      );

      // Delete related staff data if exists
      await this.databaseService.query(
        'DELETE FROM "Staff" WHERE "userId" = $1',
        [userId],
      );

      // Delete related verification tokens
      await this.databaseService.query(
        'DELETE FROM "VerificationToken" WHERE "userId" = $1',
        [userId],
      );

      // Delete related bookings
      await this.databaseService.query(
        'DELETE FROM "Booking" WHERE "clientId" = $1 OR "businessId" IN (SELECT id FROM "Business" WHERE "ownerId" = $1)',
        [userId],
      );

      // Delete related services
      await this.databaseService.query(
        'DELETE FROM "Service" WHERE "businessId" IN (SELECT id FROM "Business" WHERE "ownerId" = $1)',
        [userId],
      );

      // Delete related withdrawals
      await this.databaseService.query(
        'DELETE FROM "Withdrawal" WHERE "businessId" IN (SELECT id FROM "Business" WHERE "ownerId" = $1)',
        [userId],
      );

      // Finally, delete the user
      const result = await this.databaseService.query(
        'DELETE FROM "User" WHERE id = $1 RETURNING *',
        [userId],
      );

      if (result.length === 0) {
        throw new NotFoundException('User not found');
      }

      return {
        success: true,
        message: 'Account deleted successfully',
        user: result[0],
      };
    } catch (error) {
      console.error('Error deleting account:', error);
      throw error;
    }
  }

  // Get user preferences
  async getUserPreferences(userId: string) {
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId is required');
    }

    // Check if user preferences exist
    const preferences = await this.databaseService.query(
      'SELECT * FROM "UserPreferences" WHERE "userId" = $1',
      [userId],
    );

    if (preferences.length === 0) {
      // Return default preferences if none exist
      return {
        id: null,
        userId,
        defaultRecurringAppointment: false,
        reminder48Hours: true,
        reminder24Hours: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    return preferences[0];
  }

  // Create or update user preferences
  async updateUserPreferences(userId: string, preferencesData: any) {
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId is required');
    }

    // Check if user preferences exist
    const existingPreferences = await this.databaseService.query(
      'SELECT * FROM "UserPreferences" WHERE "userId" = $1',
      [userId],
    );

    let query: string;
    let values: any[];

    if (existingPreferences.length > 0) {
      // Update existing preferences
      const fields: string[] = [];
      const values: any[] = [];
      let index = 1;

      if (preferencesData.defaultRecurringAppointment !== undefined) {
        fields.push(`"defaultRecurringAppointment" = $${index++}`);
        values.push(preferencesData.defaultRecurringAppointment);
      }

      if (preferencesData.reminder48Hours !== undefined) {
        fields.push(`"reminder48Hours" = $${index++}`);
        values.push(preferencesData.reminder48Hours);
      }

      if (preferencesData.reminder24Hours !== undefined) {
        fields.push(`"reminder24Hours" = $${index++}`);
        values.push(preferencesData.reminder24Hours);
      }

      if (fields.length === 0) {
        // If no fields to update, just return the existing preferences
        return existingPreferences[0];
      }

      values.push(userId); // Add userId for WHERE clause

      query = `UPDATE "UserPreferences" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE "userId" = $${index} RETURNING *`;
      const updatedPreferences = await this.databaseService.query(
        query,
        values,
      );
      return updatedPreferences[0];
    } else {
      // Create new preferences
      const fields: string[] = ['"userId"'];
      const values: any[] = [userId];
      let index = 2;

      if (preferencesData.defaultRecurringAppointment !== undefined) {
        fields.push(`"defaultRecurringAppointment"`);
        values.push(preferencesData.defaultRecurringAppointment);
        index++;
      } else {
        fields.push(`"defaultRecurringAppointment"`);
        values.push(false);
        index++;
      }

      if (preferencesData.reminder48Hours !== undefined) {
        fields.push(`"reminder48Hours"`);
        values.push(preferencesData.reminder48Hours);
        index++;
      } else {
        fields.push(`"reminder48Hours"`);
        values.push(true);
        index++;
      }

      if (preferencesData.reminder24Hours !== undefined) {
        fields.push(`"reminder24Hours"`);
        values.push(preferencesData.reminder24Hours);
        index++;
      } else {
        fields.push(`"reminder24Hours"`);
        values.push(true);
        index++;
      }

      query = `INSERT INTO "UserPreferences" (${fields.join(', ')}) VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`;
      const createdPreferences = await this.databaseService.query(
        query,
        values,
      );
      return createdPreferences[0];
    }
  }
}

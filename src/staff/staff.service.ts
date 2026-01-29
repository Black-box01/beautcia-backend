import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';

@Injectable()
export class StaffService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly cloudinaryService: CloudinaryService
  ) {}

  async findAll() {
    const staff = await this.databaseService.query(
      `SELECT s.*, u.email as "userEmail", u.name as "userName", b.name as "businessName", b.email as "businessEmail", b.phone as "businessPhone"
       FROM "Staff" s 
       LEFT JOIN "User" u ON s."userId" = u.id
       LEFT JOIN "Business" b ON s."businessId" = b.id`
    );

    // Add related data
    const staffWithDetails = await Promise.all(
      staff.map(async (staffMember) => {
        const bookings = await this.databaseService.query(
          'SELECT * FROM "Booking" WHERE "staffId" = $1',
          [staffMember.id]
        );
        
        // Get business details
        const businesses = await this.databaseService.query(
          'SELECT * FROM "Business" WHERE id = $1',
          [staffMember.businessId]
        );
        
        return {
          ...staffMember,
          user: staffMember.userId ? {
            id: staffMember.userId,
            email: staffMember.userEmail,
            name: staffMember.userName,
            role: 'staff'
          } : null,
          staffBookings: bookings,
          business: businesses.length > 0 ? businesses[0] : null
        };
      })
    );

    return staffWithDetails;
  }

  async findAllByBusiness(businessId: string) {
    const staff = await this.databaseService.query(
      `SELECT s.*, u.email as "userEmail", u.name as "userName" 
       FROM "Staff" s 
       LEFT JOIN "User" u ON s."userId" = u.id 
       WHERE s."businessId" = $1`,
      [businessId]
    );

    // Add related data
    const staffWithDetails = await Promise.all(
      staff.map(async (staffMember) => {
        const bookings = await this.databaseService.query(
          'SELECT * FROM "Booking" WHERE "staffId" = $1',
          [staffMember.id]
        );
        
        // Get business details
        const businesses = await this.databaseService.query(
          'SELECT * FROM "Business" WHERE id = $1',
          [staffMember.businessId]
        );
        
        return {
          ...staffMember,
          user: staffMember.userId ? {
            id: staffMember.userId,
            email: staffMember.userEmail,
            name: staffMember.userName,
            role: 'staff'
          } : null,
          staffBookings: bookings,
          business: businesses.length > 0 ? businesses[0] : null
        };
      })
    );

    return staffWithDetails;
  }

  async findOne(id: string) {
    const staff = await this.databaseService.query(
      `SELECT s.*, u.email as "userEmail", u.name as "userName", b.name as "businessName" 
       FROM "Staff" s 
       LEFT JOIN "User" u ON s."userId" = u.id 
       LEFT JOIN "Business" b ON s."businessId" = b.id 
       WHERE s.id = $1`,
      [id]
    );

    if (staff.length === 0) {
      throw new NotFoundException(`Staff with ID ${id} not found`);
    }

    const staffMember = staff[0];
    
    // Get bookings
    const bookings = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE "staffId" = $1',
      [staffMember.id]
    );
    
    // Get business
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [staffMember.businessId]
    );

    return {
      ...staffMember,
      business: businesses.length > 0 ? businesses[0] : null,
      user: staffMember.userId ? {
        id: staffMember.userId,
        email: staffMember.userEmail,
        name: staffMember.userName,
        role: 'staff'
      } : null,
      staffBookings: bookings
    };
  }

  async findBusinessById(businessId: string) {
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [businessId]
    );
    
    return businesses.length > 0 ? businesses[0] : null;
  }

  async findStaffWithBusiness(id: string) {
    const staff = await this.databaseService.query(
      `SELECT s.*, b.name as "businessName" 
       FROM "Staff" s 
       LEFT JOIN "Business" b ON s."businessId" = b.id 
       WHERE s.id = $1`,
      [id]
    );
    
    if (staff.length === 0) {
      return null;
    }
    
    const staffMember = staff[0];
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [staffMember.businessId]
    );
    
    return {
      ...staffMember,
      business: businesses.length > 0 ? businesses[0] : null
    };
  }

  async create(businessId: string, data: any) {
    const newStaff = await this.databaseService.query(
      `INSERT INTO "Staff" (id, name, title, specialization, experience, rating, "reviewCount", "isAvailable", "businessId", "profileImageUrl", "createdAt", "updatedAt") 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW()) 
       RETURNING *`,
      [
        (await import('uuid')).v4(),
        data.name,
        data.title || null,
        data.specialization || null,
        data.experience || null,
        0,
        0,
        true,
        businessId,
        data.profileImageUrl || null
      ]
    );

    const staffMember = newStaff[0];
    
    // Get business and user details
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [staffMember.businessId]
    );
    
    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [staffMember.userId]
    );

    return {
      ...staffMember,
      business: businesses.length > 0 ? businesses[0] : null,
      user: users.length > 0 ? users[0] : null
    };
  }

  async update(id: string, data: any) {
    try {
      // Build the update query dynamically based on provided fields
      const fields: string[] = [];
      const values: any[] = [];
      let index = 1;
      
      if (data.name !== undefined) {
        fields.push(`name = $${index++}`);
        values.push(data.name);
      }
      
      if (data.title !== undefined) {
        fields.push(`title = $${index++}`);
        values.push(data.title);
      }
      
      if (data.specialization !== undefined) {
        fields.push(`specialization = $${index++}`);
        values.push(data.specialization);
      }
      
      if (data.experience !== undefined) {
        fields.push(`experience = $${index++}`);
        values.push(data.experience);
      }
      
      if (data.isAvailable !== undefined) {
        fields.push(`"isAvailable" = $${index++}`);
        values.push(data.isAvailable);
      }
      
      if (data.profileImageUrl !== undefined) {
        fields.push(`"profileImageUrl" = $${index++}`);
        values.push(data.profileImageUrl);
      }
      
      if (data.rating !== undefined) {
        fields.push(`rating = $${index++}`);
        values.push(parseFloat(data.rating));
      }
      
      if (data.reviewCount !== undefined) {
        fields.push(`"reviewCount" = $${index++}`);
        values.push(parseInt(data.reviewCount, 10));
      }
      
      if (data.businessId !== undefined) {
        fields.push(`"businessId" = $${index++}`);
        values.push(data.businessId);
      }
      
      if (data.userId !== undefined) {
        fields.push(`"userId" = $${index++}`);
        values.push(data.userId);
      }
      
      if (fields.length === 0) {
        // If no fields to update, just fetch the staff member
        return await this.findOne(id);
      }
      
      values.push(id); // Add id for WHERE clause
      
      const query = `UPDATE "Staff" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${index} RETURNING *`;
      const updatedStaff = await this.databaseService.query(query, values);

      if (updatedStaff.length === 0) {
        throw new NotFoundException(`Staff with ID ${id} not found`);
      }

      const staffMember = updatedStaff[0];
      
      // Get business and user details
      const businesses = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [staffMember.businessId]
      );
      
      const users = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [staffMember.userId]
      );

      return {
        ...staffMember,
        business: businesses.length > 0 ? businesses[0] : null,
        user: users.length > 0 ? users[0] : null
      };
    } catch (error) {
      throw new NotFoundException(`Staff with ID ${id} not found`);
    }
  }

  async remove(id: string) {
    try {
      const deletedStaff = await this.databaseService.query(
        'DELETE FROM "Staff" WHERE id = $1 RETURNING *',
        [id]
      );

      if (deletedStaff.length === 0) {
        throw new NotFoundException(`Staff with ID ${id} not found`);
      }

      return deletedStaff[0];
    } catch (error) {
      throw new NotFoundException(`Staff with ID ${id} not found`);
    }
  }

  async assignToUser(staffId: string, userId: string) {
    try {
      const updatedStaff = await this.databaseService.query(
        'UPDATE "Staff" SET "userId" = $1, "updatedAt" = NOW() WHERE id = $2 RETURNING *',
        [userId, staffId]
      );

      if (updatedStaff.length === 0) {
        throw new NotFoundException(`Staff with ID ${staffId} not found`);
      }

      const staffMember = updatedStaff[0];
      
      // Also update user role to staff
      await this.databaseService.query(
        'UPDATE "User" SET role = $1, "updatedAt" = NOW() WHERE id = $2',
        ['staff', userId]
      );

      // Get business and user details
      const businesses = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE id = $1',
        [staffMember.businessId]
      );
      
      const users = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [staffMember.userId]
      );

      return {
        ...staffMember,
        business: businesses.length > 0 ? businesses[0] : null,
        user: users.length > 0 ? users[0] : null
      };
    } catch (error) {
      throw new NotFoundException(`Staff with ID ${staffId} not found`);
    }
  }

  async updateRating(staffId: string) {
    // Calculate average rating from bookings
    const bookings = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE "staffId" = $1 AND status = $2',
      [staffId, 'completed']
    );

    if (bookings.length === 0) {
      const updatedStaff = await this.databaseService.query(
        'UPDATE "Staff" SET rating = $1, "reviewCount" = $2, "updatedAt" = NOW() WHERE id = $3 RETURNING *',
        [0, 0, staffId]
      );
      
      return updatedStaff[0];
    }

    // For now, we'll use a simple rating system
    // In a real application, you might have a separate Review model for staff
    const totalRating = bookings.length * 5; // Assuming 5-star rating for completed bookings
    const averageRating = totalRating / bookings.length;

    const updatedStaff = await this.databaseService.query(
      'UPDATE "Staff" SET rating = $1, "reviewCount" = $2, "updatedAt" = NOW() WHERE id = $3 RETURNING *',
      [averageRating, bookings.length, staffId]
    );
    
    return updatedStaff[0];
  }

  async uploadStaffImage(image: any) {
    return this.cloudinaryService.uploadImage(image);
  }

  async updateStaffProfileImage(staffId: string, profileImageUrl: string) {
    const updatedStaff = await this.databaseService.query(
      'UPDATE "Staff" SET "profileImageUrl" = $1, "updatedAt" = NOW() WHERE id = $2 RETURNING *',
      [profileImageUrl, staffId]
    );
    
    if (updatedStaff.length === 0) {
      throw new NotFoundException(`Staff with ID ${staffId} not found`);
    }
    
    return updatedStaff[0];
  }
}
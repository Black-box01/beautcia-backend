import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class UsersService {
  constructor(private readonly databaseService: DatabaseService) {}

  async findAll() {
    const users = await this.databaseService.query(
      'SELECT * FROM "User" ORDER BY "createdAt" DESC',
    );
    return users;
  }

  async findOne(id: string) {
    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [id],
    );
    
    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }
    
    return users[0];
  }

  async findReferrals(userId: string) {
    // Get all users referred by this user
    const referrals = await this.databaseService.query(
      `SELECT 
        u.id,
        u.email,
        u.name,
        u."referralCode",
        u."referredBy",
        u.role,
        u."createdAt",
        u."profileImageUrl",
        u."phoneNumber",
        u.balance
       FROM "User" u
       WHERE u."referredBy" = $1
       ORDER BY u."createdAt" DESC`,
      [userId],
    );
    
    return referrals;
  }

  async getFavorites(userId: string) {
    const users = await this.databaseService.query(
      'SELECT "favoriteBusinessIds" FROM "User" WHERE id = $1',
      [userId],
    );
    
    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }
    
    return users[0].favoriteBusinessIds || [];
  }

  async addToFavorites(userId: string, businessId: string) {
    // Get current favorites
    const users = await this.databaseService.query(
      'SELECT "favoriteBusinessIds" FROM "User" WHERE id = $1',
      [userId],
    );
    
    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }
    
    const currentFavorites = users[0].favoriteBusinessIds || [];
    
    // Add business ID if not already present
    if (!currentFavorites.includes(businessId)) {
      currentFavorites.push(businessId);
      
      // Update the user's favorites
      await this.databaseService.query(
        'UPDATE "User" SET "favoriteBusinessIds" = $1, "updatedAt" = NOW() WHERE id = $2',
        [currentFavorites, userId],
      );
    }
    
    return { success: true, favoriteBusinessIds: currentFavorites };
  }

  async removeFromFavorites(userId: string, businessId: string) {
    // Get current favorites
    const users = await this.databaseService.query(
      'SELECT "favoriteBusinessIds" FROM "User" WHERE id = $1',
      [userId],
    );
    
    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }
    
    let currentFavorites = users[0].favoriteBusinessIds || [];
    
    // Remove business ID if present
    currentFavorites = currentFavorites.filter((id: string) => id !== businessId);
    
    // Update the user's favorites
    await this.databaseService.query(
      'UPDATE "User" SET "favoriteBusinessIds" = $1, "updatedAt" = NOW() WHERE id = $2',
      [currentFavorites, userId],
    );
    
    return { success: true, favoriteBusinessIds: currentFavorites };
  }

  async update(id: string, updateData: any) {
    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    // Build dynamic update query
    Object.keys(updateData).forEach((key) => {
      if (key !== 'id' && key !== 'createdAt' && key !== 'updatedAt') {
        fields.push(`"${key}" = $${paramIndex}`);
        values.push(updateData[key]);
        paramIndex++;
      }
    });

    if (fields.length === 0) {
      throw new Error('No valid fields to update');
    }

    fields.push('"updatedAt" = NOW()');
    values.push(id);

    const query = `
      UPDATE "User"
      SET ${fields.join(', ')}
      WHERE id = $${paramIndex}
      RETURNING *
    `;

    const users = await this.databaseService.query(query, values);
    
    if (users.length === 0) {
      throw new NotFoundException('User not found');
    }
    
    return users[0];
  }

  async delete(id: string) {
    await this.databaseService.query('DELETE FROM "User" WHERE id = $1', [id]);
    return { success: true, message: 'User deleted successfully' };
  }
}
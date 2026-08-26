import {
  Controller,
  Get,
  Put,
  Post,
  Delete,
  Body,
  UseGuards,
  Request,
  UsePipes,
  ValidationPipe,
  UseInterceptors,
  UploadedFile,
  HttpException,
  HttpStatus,
  Param,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserService } from './user.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateBusinessProfileDto } from './dto/update-business-profile.dto';
import { UpdateColumnDto } from './dto/update-column.dto';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { DatabaseService } from '../database/database.service';

@Controller('users')
// @UseGuards(JwtAuthGuard) // Temporarily disabled for admin dashboard
export class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly databaseService: DatabaseService,
  ) {}

  // Admin endpoint - get ALL users without restrictions
  @Get()
  async getAllUsers() {
    const users = await this.databaseService.query(
      `SELECT id, email, name, role, balance, "isEmailVerified", "profileImageUrl", "createdAt", "updatedAt", "phoneNumber", "pushToken", "referralCode", "referredBy", "state", "city"
       FROM "User"
       ORDER BY "createdAt" DESC`,
    );
    return users;
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  async getProfile(@Request() req) {
    return this.userService.findOneById(req.user.userId);
  }

  @Put('profile')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe())
  async updateProfile(
    @Request() req,
    @Body() updateProfileDto: UpdateProfileDto,
  ) {
    return this.userService.updateProfile(req.user.userId, updateProfileDto);
  }

  @Put('profile/column')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe())
  async updateUserColumn(@Request() req, @Body() updateData: UpdateColumnDto) {
    return this.userService.updateUserColumn(req.user.userId, updateData);
  }

  @Post('business')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe())
  async createBusinessProfile(
    @Request() req,
    @Body() updateBusinessProfileDto: UpdateBusinessProfileDto,
  ) {
    return this.userService.createBusinessProfile(
      req.user.userId,
      updateBusinessProfileDto,
    );
  }

  @Put('business')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe())
  async updateBusinessProfile(
    @Request() req,
    @Body() updateBusinessProfileDto: UpdateBusinessProfileDto,
  ) {
    console.log('Received update business profile request');
    console.log('User ID from request:', req.user.userId);
    console.log('Update data from request body:', updateBusinessProfileDto);

    return this.userService.updateBusinessProfile(
      req.user.userId,
      updateBusinessProfileDto,
    );
  }

  // Admin endpoint - update any user by ID (must come after specific routes)
  @Put(':id')
  async updateUserById(@Param('id') userId: string, @Body() updateData: any) {
    console.log('Admin updating user:', userId, updateData);
    try {
      // Build the update query dynamically based on provided fields
      const fields: string[] = [];
      const values: any[] = [];
      let index = 1;

      if (updateData.name !== undefined) {
        fields.push(`name = $${index++}`);
        values.push(updateData.name);
      }

      if (updateData.email !== undefined) {
        fields.push(`email = $${index++}`);
        values.push(updateData.email);
      }

      if (updateData.role !== undefined) {
        fields.push(`role = $${index++}`);
        values.push(updateData.role);
      }

      if (updateData.phoneNumber !== undefined) {
        fields.push(`"phoneNumber" = $${index++}`);
        values.push(updateData.phoneNumber);
      }

      if (updateData.address !== undefined) {
        fields.push(`address = $${index++}`);
        values.push(updateData.address);
      }

      if (updateData.balance !== undefined) {
        fields.push(`balance = $${index++}`);
        values.push(parseFloat(updateData.balance));
      }

      if (updateData.isEmailVerified !== undefined) {
        fields.push(`"isEmailVerified" = $${index++}`);
        values.push(
          updateData.isEmailVerified === true ||
            updateData.isEmailVerified === 'true',
        );
      }

      if (updateData.profileImageUrl !== undefined) {
        fields.push(`"profileImageUrl" = $${index++}`);
        values.push(updateData.profileImageUrl);
      }

      if (updateData.pushToken !== undefined) {
        fields.push(`"pushToken" = $${index++}`);
        values.push(updateData.pushToken);
      }

      if (fields.length === 0) {
        throw new HttpException('No fields to update', HttpStatus.BAD_REQUEST);
      }

      values.push(userId); // Add userId for WHERE clause

      const query = `UPDATE "User" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${index} RETURNING id, email, name, role, balance, "isEmailVerified", "profileImageUrl", "createdAt", "updatedAt"`;
      console.log('Update query:', query, values);
      const updatedUsers = await this.databaseService.query(query, values);

      if (updatedUsers.length === 0) {
        throw new HttpException('User not found', HttpStatus.NOT_FOUND);
      }

      console.log('User updated successfully:', updatedUsers[0]);
      return updatedUsers[0];
    } catch (error) {
      console.error('Error updating user:', error);
      throw new HttpException(
        error.message || 'Failed to update user',
        error.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Admin endpoint - delete any user by ID (must come after specific routes)
  @Delete(':id')
  async deleteUserById(@Param('id') userId: string) {
    console.log('Admin deleting user:', userId);
    try {
      // Check if user exists
      const users = await this.databaseService.query(
        'SELECT id FROM "User" WHERE id = $1',
        [userId],
      );

      if (users.length === 0) {
        throw new HttpException('User not found', HttpStatus.NOT_FOUND);
      }

      // Delete the user
      await this.databaseService.query('DELETE FROM "User" WHERE id = $1', [
        userId,
      ]);

      console.log('User deleted successfully:', userId);
      return { message: 'User deleted successfully' };
    } catch (error) {
      console.error('Error deleting user:', error);
      throw new HttpException(
        error.message || 'Failed to delete user',
        error.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('profile/image')
  @UseInterceptors(FileInterceptor('image'))
  async uploadProfileImage(@Request() req, @UploadedFile() file: any) {
    if (!file) {
      throw new HttpException('No file uploaded', HttpStatus.BAD_REQUEST);
    }

    try {
      // Upload image to Cloudinary
      const uploadResult = await this.cloudinaryService.uploadImage(file);

      // Update user profile with image URL
      const updateProfileDto = new UpdateProfileDto();
      updateProfileDto.profileImageUrl = uploadResult.url;

      const updatedUser = await this.userService.updateProfile(
        req.user.userId,
        updateProfileDto,
      );

      return {
        message: 'Profile image uploaded successfully',
        profileImageUrl: uploadResult.url,
        user: updatedUser,
      };
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to upload profile image',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('business/image')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('image'))
  async uploadBusinessImage(@Request() req, @UploadedFile() file: any) {
    if (!file) {
      throw new HttpException('No file uploaded', HttpStatus.BAD_REQUEST);
    }

    try {
      console.log('Starting business image upload for user:', req.user.userId);

      // Upload image to Cloudinary
      const uploadResult = await this.cloudinaryService.uploadImage(file);
      console.log('Cloudinary upload result:', uploadResult.url);

      // Check if user already has a business by querying the database directly
      const existingBusinesses = await this.databaseService.query(
        'SELECT * FROM "Business" WHERE "ownerId" = $1',
        [req.user.userId],
      );

      console.log('Existing businesses found:', existingBusinesses.length);

      // If user doesn't have a business yet, create a minimal business profile first
      if (existingBusinesses.length === 0) {
        console.log(
          'No existing business found, creating new business profile',
        );
        // Create a minimal business profile with a default name
        const minimalBusinessData = new UpdateBusinessProfileDto();
        minimalBusinessData.businessName = 'New Business'; // Default name that will be updated later

        await this.userService.createBusinessProfile(
          req.user.userId,
          minimalBusinessData,
        );
      }

      // Update business profile with image URL
      const updateBusinessProfileDto = new UpdateBusinessProfileDto();
      updateBusinessProfileDto.profileImageUrl = uploadResult.url;

      console.log(
        'Updating business profile with image URL:',
        uploadResult.url,
      );

      const updatedBusiness = await this.userService.updateBusinessProfile(
        req.user.userId,
        updateBusinessProfileDto,
      );

      console.log('Updated business result:', updatedBusiness);

      return {
        message: 'Business image uploaded successfully',
        profileImageUrl: uploadResult.url,
        business: updatedBusiness,
      };
    } catch (error) {
      console.error('Error in uploadBusinessImage:', error);
      throw new HttpException(
        error.message || 'Failed to upload business image',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // New endpoint for handling push tokens
  @Post(':userId/push-token')
  @UseGuards(JwtAuthGuard)
  async savePushToken(@Request() req, @Body('pushToken') pushToken: string) {
    // Validate that the user ID in the request matches the authenticated user
    if (req.user.userId !== req.params.userId) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    return this.userService.savePushToken(req.user.userId, pushToken);
  }

  // New endpoint for deleting user account
  @Delete('profile')
  @UseGuards(JwtAuthGuard)
  async deleteAccount(@Request() req) {
    try {
      const result = await this.userService.deleteAccount(req.user.userId);
      return result;
    } catch (error) {
      throw new HttpException(
        error.message || 'Failed to delete account',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Get user preferences
  @Get(':userId/preferences')
  @UseGuards(JwtAuthGuard)
  async getUserPreferences(@Request() req, @Param('userId') userId: string) {
    // Validate that the user ID in the request matches the authenticated user
    if (req.user.userId !== userId) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    return this.userService.getUserPreferences(userId);
  }

  // Create or update user preferences
  @Put(':userId/preferences')
  @UseGuards(JwtAuthGuard)
  async updateUserPreferences(
    @Request() req,
    @Param('userId') userId: string,
    @Body() preferencesData: any,
  ) {
    // Validate that the user ID in the request matches the authenticated user
    if (req.user.userId !== userId) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    return this.userService.updateUserPreferences(userId, preferencesData);
  }

  // Create user preferences (alternative endpoint)
  @Post(':userId/preferences')
  @UseGuards(JwtAuthGuard)
  async createUserPreferences(
    @Request() req,
    @Param('userId') userId: string,
    @Body() preferencesData: any,
  ) {
    // Validate that the user ID in the request matches the authenticated user
    if (req.user.userId !== userId) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    return this.userService.updateUserPreferences(userId, preferencesData);
  }

  // Get user referrals (for admin panel)
  @Get(':userId/referrals')
  async getUserReferrals(@Param('userId') userId: string) {
    try {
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
    } catch (error) {
      console.error('Error fetching user referrals:', error);
      throw new HttpException(
        error.message || 'Failed to fetch referrals',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get(':userId/favorites')
  async getUserFavorites(@Param('userId') userId: string) {
    try {
      const users = await this.databaseService.query(
        'SELECT "favoriteBusinessIds" FROM "User" WHERE id = $1',
        [userId],
      );
      
      if (users.length === 0) {
        return [];
      }
      
      return users[0].favoriteBusinessIds || [];
    } catch (error) {
      console.error('Error fetching favorites:', error);
      return [];
    }
  }

  @Post(':userId/favorites/:businessId')
  async addToFavorites(
    @Param('userId') userId: string,
    @Param('businessId') businessId: string,
  ) {
    try {
      const users = await this.databaseService.query(
        'SELECT "favoriteBusinessIds" FROM "User" WHERE id = $1',
        [userId],
      );
      
      if (users.length === 0) {
        return { success: false, message: 'User not found' };
      }
      
      const currentFavorites = users[0].favoriteBusinessIds || [];
      
      if (!currentFavorites.includes(businessId)) {
        currentFavorites.push(businessId);
        
        await this.databaseService.query(
          'UPDATE "User" SET "favoriteBusinessIds" = $1, "updatedAt" = NOW() WHERE id = $2',
          [currentFavorites, userId],
        );
      }
      
      return { success: true, favoriteBusinessIds: currentFavorites };
    } catch (error) {
      console.error('Error adding to favorites:', error);
      return { success: false, message: 'Failed to add favorite' };
    }
  }

  @Delete(':userId/favorites/:businessId')
  async removeFromFavorites(
    @Param('userId') userId: string,
    @Param('businessId') businessId: string,
  ) {
    try {
      const users = await this.databaseService.query(
        'SELECT "favoriteBusinessIds" FROM "User" WHERE id = $1',
        [userId],
      );
      
      if (users.length === 0) {
        return { success: false, message: 'User not found' };
      }
      
      let currentFavorites = users[0].favoriteBusinessIds || [];
      currentFavorites = currentFavorites.filter((id: string) => id !== businessId);
      
      await this.databaseService.query(
        'UPDATE "User" SET "favoriteBusinessIds" = $1, "updatedAt" = NOW() WHERE id = $2',
        [currentFavorites, userId],
      );
      
      return { success: true, favoriteBusinessIds: currentFavorites };
    } catch (error) {
      console.error('Error removing from favorites:', error);
      return { success: false, message: 'Failed to remove favorite' };
    }
  }
}

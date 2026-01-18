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
@UseGuards(JwtAuthGuard)
export class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly databaseService: DatabaseService,
  ) {}

  @Get('profile')
  async getProfile(@Request() req) {
    return this.userService.findOneById(req.user.userId);
  }

  @Put('profile')
  @UsePipes(new ValidationPipe())
  async updateProfile(@Request() req, @Body() updateProfileDto: UpdateProfileDto) {
    return this.userService.updateProfile(req.user.userId, updateProfileDto);
  }

  @Put('profile/column')
  @UsePipes(new ValidationPipe())
  async updateUserColumn(@Request() req, @Body() updateData: UpdateColumnDto) {
    return this.userService.updateUserColumn(req.user.userId, updateData);
  }

  @Post('business')
  @UsePipes(new ValidationPipe())
  async createBusinessProfile(@Request() req, @Body() updateBusinessProfileDto: UpdateBusinessProfileDto) {
    return this.userService.createBusinessProfile(req.user.userId, updateBusinessProfileDto);
  }

  @Put('business')
  @UsePipes(new ValidationPipe())
  async updateBusinessProfile(@Request() req, @Body() updateBusinessProfileDto: UpdateBusinessProfileDto) {
    console.log('Received update business profile request');
    console.log('User ID from request:', req.user.userId);
    console.log('Update data from request body:', updateBusinessProfileDto);
    
    return this.userService.updateBusinessProfile(req.user.userId, updateBusinessProfileDto);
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
      
      const updatedUser = await this.userService.updateProfile(req.user.userId, updateProfileDto);
      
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
        [req.user.userId]
      );
      
      console.log('Existing businesses found:', existingBusinesses.length);
      
      // If user doesn't have a business yet, create a minimal business profile first
      if (existingBusinesses.length === 0) {
        console.log('No existing business found, creating new business profile');
        // Create a minimal business profile with a default name
        const minimalBusinessData = new UpdateBusinessProfileDto();
        minimalBusinessData.businessName = 'New Business'; // Default name that will be updated later
        
        await this.userService.createBusinessProfile(req.user.userId, minimalBusinessData);
      }
      
      // Update business profile with image URL
      const updateBusinessProfileDto = new UpdateBusinessProfileDto();
      updateBusinessProfileDto.profileImageUrl = uploadResult.url;
      
      console.log('Updating business profile with image URL:', uploadResult.url);
      
      const updatedBusiness = await this.userService.updateBusinessProfile(req.user.userId, updateBusinessProfileDto);
      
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
  async savePushToken(
    @Request() req,
    @Body('pushToken') pushToken: string
  ) {
    // Validate that the user ID in the request matches the authenticated user
    if (req.user.userId !== req.params.userId) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }
    
    return this.userService.savePushToken(req.user.userId, pushToken);
  }

  // New endpoint for deleting user account
  @Delete('profile')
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
  async getUserPreferences(@Request() req, @Param('userId') userId: string) {
    // Validate that the user ID in the request matches the authenticated user
    if (req.user.userId !== userId) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }
    
    return this.userService.getUserPreferences(userId);
  }

  // Create or update user preferences
  @Put(':userId/preferences')
  async updateUserPreferences(
    @Request() req, 
    @Param('userId') userId: string, 
    @Body() preferencesData: any
  ) {
    // Validate that the user ID in the request matches the authenticated user
    if (req.user.userId !== userId) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }
    
    return this.userService.updateUserPreferences(userId, preferencesData);
  }

  // Create user preferences (alternative endpoint)
  @Post(':userId/preferences')
  async createUserPreferences(
    @Request() req, 
    @Param('userId') userId: string, 
    @Body() preferencesData: any
  ) {
    // Validate that the user ID in the request matches the authenticated user
    if (req.user.userId !== userId) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }
    
    return this.userService.updateUserPreferences(userId, preferencesData);
  }
}
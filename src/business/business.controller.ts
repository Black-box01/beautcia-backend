import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
  UploadedFiles,
  UseInterceptors,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { BusinessService } from './business.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Multer } from 'multer';

@Controller('businesses')
// @UseGuards(JwtAuthGuard) // Temporarily disabled for admin dashboard
export class BusinessController {
  constructor(private readonly businessService: BusinessService) {}

  @Get()
  async findAll() {
    return this.businessService.findAll();
  }

  @Get('top-rated')
  async getTopRated(@Query('limit') limit?: string) {
    const limitNumber = limit ? parseInt(limit, 10) : 10;
    return this.businessService.getTopRated(limitNumber);
  }

  @Get('search')
  async search(@Query('q') query: string) {
    if (!query) {
      return [];
    }
    return this.businessService.search({ query });
  }

  @Get('filter')
  async filterAndSearch(
    @Query('q') query?: string,
    @Query('category') category?: string,
    @Query('location') location?: string,
    @Query('minRating') minRating?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const filterOptions: any = {};

    if (query) filterOptions.query = query;
    if (category) filterOptions.category = category;
    if (location) filterOptions.location = location;
    if (minRating) filterOptions.minRating = parseFloat(minRating);
    if (limit) filterOptions.limit = parseInt(limit, 10);
    if (offset) filterOptions.offset = parseInt(offset, 10);

    return this.businessService.filterAndSearch(filterOptions);
  }

  @Get('category/:category')
  async getByCategory(
    @Param('category') category: string,
    @Query('limit') limit?: string,
  ) {
    const limitNumber = limit ? parseInt(limit, 10) : 20;
    return this.businessService.getByCategory(category, limitNumber);
  }

  @Get('my-business')
  @UseGuards(JwtAuthGuard)
  async getMyBusiness(@Request() req) {
    console.log('Get my business request received');
    console.log('User from request:', req.user);

    if (!req.user || !req.user.userId) {
      console.log('No user or userId in request');
      return null;
    }

    const result = await this.businessService.findByOwner(req.user.userId);
    console.log('Business service result:', JSON.stringify(result, null, 2));
    return result;
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.businessService.findOne(id);
  }

  // Admin endpoint - update business by ID
  @Put(':id')
  async updateBusinessById(@Param('id') id: string, @Body() updateData: any) {
    console.log('Admin updating business:', id, updateData);
    try {
      // Use the existing updateBusinessProfile method
      const result = await this.businessService.updateBusinessProfile(
        id,
        updateData,
      );
      console.log('Business updated successfully:', result);
      return result;
    } catch (error) {
      console.error('Error updating business:', error);
      throw new HttpException(
        error.message || 'Failed to update business',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Admin endpoint - delete business by ID
  @Delete(':id')
  async deleteBusinessById(@Param('id') id: string) {
    console.log('Admin deleting business:', id);
    try {
      const result = await this.businessService.deleteBusiness(id);
      console.log('Business deleted successfully:', id);
      return { message: 'Business deleted successfully', ...result };
    } catch (error) {
      console.error('Error deleting business:', error);
      throw new HttpException(
        error.message || 'Failed to delete business',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('profile/:id')
  async updateBusinessProfile(
    @Param('id') id: string,
    @Body()
    profileData: {
      name?: string;
      description?: string;
      address?: string;
      city?: string;
      state?: string;
      zipCode?: string;
      phone?: string;
      email?: string;
      website?: string;
      location?: string;
      serviceLocation?: string;
      serviceAreas?: string;
      serviceArea?: number;
      idType?: string;
      workDays?: string;
      workHours?: any;
      accountName?: string;
      accountNumber?: string;
      bankName?: string;
      galleryImages?: string[];
      profileImageUrl?: string;
    },
  ) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    return this.businessService.updateBusinessProfile(id, profileData);
  }

  @Post('work-hours/:id')
  async setWorkHours(
    @Param('id') id: string,
    @Body() workHours: { [day: string]: { open: string; close: string } },
  ) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    return this.businessService.setWorkHours(id, workHours);
  }

  @Get('work-hours/:id')
  async getWorkHours(@Param('id') id: string) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    return this.businessService.getWorkHours(id);
  }

  @Post('id-images/:id')
  @UseInterceptors(FilesInterceptor('images', 3)) // Increased from 2 to 3 to accommodate facial image
  async uploadIdImages(
    @Param('id') id: string,
    @Body('idType') idType: string,
    @Body('existingFrontUrl') existingFrontUrl: string,
    @Body('existingBackUrl') existingBackUrl: string,
    @Body('existingFacialUrl') existingFacialUrl: string,
    @UploadedFiles() images: Array<any>,
  ) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    // Debug logging to understand what we're receiving
    console.log('Controller received images:', images);
    console.log('Controller received existingFrontUrl:', existingFrontUrl);
    console.log('Controller received existingBackUrl:', existingBackUrl);
    console.log('Controller received existingFacialUrl:', existingFacialUrl);

    // Handle the case where we might have existing images
    let frontImage, backImage, facialImage;
    let validImages: any[] = []; // Declare validImages in outer scope

    // Process images based on what we received
    if (images && images.length > 0) {
      // Filter out any null/undefined values from the images array
      validImages = images.filter((img) => img !== null && img !== undefined);
      console.log('Valid images after filtering:', validImages);

      // When we receive uploaded images, they take precedence over existing URLs
      // The frontend sends images in order: front, back, facial (when applicable)
      if (validImages.length >= 1) {
        frontImage = validImages[0]; // First uploaded image is front
      } else {
        frontImage = existingFrontUrl;
      }

      if (validImages.length >= 2) {
        backImage = validImages[1]; // Second uploaded image is back
      } else {
        backImage = existingBackUrl;
      }

      if (validImages.length >= 3) {
        facialImage = validImages[2]; // Third uploaded image is facial verification
      } else {
        facialImage = existingFacialUrl;
      }

      console.log('Mapping: Using uploaded images with existing URL fallbacks');
    } else {
      // We only have existing URLs
      frontImage = existingFrontUrl;
      backImage = existingBackUrl;
      facialImage = existingFacialUrl;
      console.log('Using only existing URLs');
    }

    // Debug logging to understand what we're sending to the service
    console.log('Sending to service - frontImage:', frontImage);
    console.log('Sending to service - backImage:', backImage);
    console.log('Sending to service - facialImage:', facialImage);

    // Validate that we have the required images
    if (!frontImage || !backImage) {
      throw new Error('Both front and back images are required');
    }

    // Additional validation to ensure we have proper image objects when needed
    // Only validate if we're actually trying to upload new images
    if (images && images.length > 0) {
      // If we're uploading a front image, make sure it has the required properties
      if (
        validImages.length >= 1 &&
        frontImage &&
        typeof frontImage === 'object'
      ) {
        if (!frontImage.buffer && !frontImage.path && !frontImage.uri) {
          throw new Error(
            'Front image file format not supported. Must have buffer, path, or uri property.',
          );
        }
      }

      // If we're uploading a back image, make sure it has the required properties
      if (
        validImages.length >= 2 &&
        backImage &&
        typeof backImage === 'object'
      ) {
        if (!backImage.buffer && !backImage.path && !backImage.uri) {
          throw new Error(
            'Back image file format not supported. Must have buffer, path, or uri property.',
          );
        }
      }

      // If we're uploading a facial image, make sure it has the required properties
      if (
        validImages.length >= 3 &&
        facialImage &&
        typeof facialImage === 'object'
      ) {
        if (!facialImage.buffer && !facialImage.path && !facialImage.uri) {
          throw new Error(
            'Facial image file format not supported. Must have buffer, path, or uri property.',
          );
        }
      }
    }

    return this.businessService.uploadIdImages(
      id,
      idType,
      frontImage,
      backImage,
      facialImage,
    );
  }

  @Post('bank-details/:id')
  async updateBankDetails(
    @Param('id') id: string,
    @Body()
    bankDetails: {
      accountName?: string;
      accountNumber?: string;
      bankName?: string;
    },
  ) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    return this.businessService.updateBusinessProfile(id, bankDetails);
  }

  @Post('gallery/:id')
  async updateGallery(
    @Param('id') id: string,
    @Body()
    galleryData: {
      galleryImages?: string[];
    },
  ) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    return this.businessService.updateBusinessProfile(id, galleryData);
  }

  @Post('gallery-upload/:id')
  @UseInterceptors(FilesInterceptor('images', 10)) // Allow up to 10 images
  async uploadGalleryImages(
    @Param('id') id: string,
    @UploadedFiles() images: Array<any>,
  ) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    if (!images || images.length === 0) {
      throw new Error('At least one image is required');
    }

    // Upload images to Cloudinary
    const uploadResults = await Promise.all(
      images.map((image) => this.businessService.uploadGalleryImage(image)),
    );

    // Get current gallery images
    const currentBusiness = await this.businessService.findOne(id);
    const currentGallery = currentBusiness.galleryImages || [];

    // Combine current and new images
    const updatedGallery = [
      ...currentGallery,
      ...uploadResults.map((result) => result.url),
    ];

    // Update business with new gallery images
    return this.businessService.updateBusinessProfile(id, {
      galleryImages: updatedGallery,
    });
  }

  @Post('gallery-delete/:id')
  async deleteGalleryImage(
    @Param('id') id: string,
    @Body()
    deleteData: {
      imageUrl: string;
    },
  ) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    if (!deleteData.imageUrl) {
      throw new Error('Image URL is required');
    }

    // Get current gallery images
    const currentBusiness = await this.businessService.findOne(id);
    const currentGallery = currentBusiness.galleryImages || [];

    // Filter out the image to be deleted
    const updatedGallery = currentGallery.filter(
      (url) => url !== deleteData.imageUrl,
    );

    // Delete image from Cloudinary
    await this.businessService.deleteGalleryImage(deleteData.imageUrl);

    // Update business with new gallery images
    return this.businessService.updateBusinessProfile(id, {
      galleryImages: updatedGallery,
    });
  }

  @Get('withdrawals/:id')
  async getBusinessWithdrawals(@Param('id') id: string) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    return this.businessService.getBusinessWithdrawals(id);
  }
}

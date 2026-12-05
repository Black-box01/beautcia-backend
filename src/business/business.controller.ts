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
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { BusinessService } from './business.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UpdateBusinessDto } from './dto/update-business.dto';
import { Cacheable, InvalidateCache } from '../cache/cache.decorators';
import {
  FilesInterceptor,
  FileFieldsInterceptor,
} from '@nestjs/platform-express';
import { Multer } from 'multer';

@Controller('businesses')
// @UseGuards(JwtAuthGuard) // Temporarily disabled for admin dashboard
export class BusinessController {
  constructor(private readonly businessService: BusinessService) {}

  @Get()
  @Cacheable('businesses', 60, { light: 'true' })
  async findAll(@Query('light') light?: string) {
    return this.businessService.findAll({ light: light === 'true' });
  }

  @Get('top-rated')
  @Cacheable('businesses', 60, { light: 'true' })
  async getTopRated(
    @Query('limit') limit?: string,
    @Query('light') light?: string,
  ) {
    const limitNumber = limit ? parseInt(limit, 10) : 10;
    return this.businessService.getTopRated(limitNumber, light === 'true');
  }

  @Get('search')
  @Cacheable('businesses', 60, { light: 'true' })
  async search(@Query('q') query: string, @Query('light') light?: string) {
    if (!query) {
      return [];
    }
    return this.businessService.search({
      query,
      light: light === 'true',
    });
  }

  @Get('filter')
  @Cacheable('businesses', 60, { light: 'true' })
  async filterAndSearch(
    @Query('q') query?: string,
    @Query('category') category?: string,
    @Query('location') location?: string,
    @Query('minRating') minRating?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('light') light?: string,
  ) {
    const filterOptions: any = {};

    if (query) filterOptions.query = query;
    if (category) filterOptions.category = category;
    if (location) filterOptions.location = location;
    if (minRating) filterOptions.minRating = parseFloat(minRating);
    if (limit) filterOptions.limit = parseInt(limit, 10);
    if (offset) filterOptions.offset = parseInt(offset, 10);
    if (light === 'true') filterOptions.light = true;

    return this.businessService.filterAndSearch(filterOptions);
  }

  @Get('category/:category')
  @Cacheable('businesses', 60, { light: 'true' })
  async getByCategory(
    @Param('category') category: string,
    @Query('limit') limit?: string,
    @Query('light') light?: string,
  ) {
    const limitNumber = limit ? parseInt(limit, 10) : 20;
    return this.businessService.getByCategory(
      category,
      limitNumber,
      light === 'true',
    );
  }

  @Get('my-business')
  @UseGuards(JwtAuthGuard)
  async getMyBusiness(@Request() req) {
    if (!req.user || !req.user.userId) {
      return null;
    }

    return this.businessService.findByOwner(req.user.userId);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.businessService.findOne(id);
  }

  // Admin endpoint - update business by ID
  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  @InvalidateCache('businesses')
  @UsePipes(new ValidationPipe({ transform: true }))
  async updateBusinessById(
    @Param('id') id: string,
    @Body() updateBusinessDto: UpdateBusinessDto,
  ) {
    console.log('Admin updating business:', id, updateBusinessDto);
    try {
      // Use the existing updateBusinessProfile method
      const result = await this.businessService.updateBusinessProfile(
        id,
        updateBusinessDto,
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
  @InvalidateCache('businesses')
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
  @InvalidateCache('businesses')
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
      latenessFeeEnabled?: boolean;
      latenessFeeAmount?: number;
      latenessFeeDuration?: number;
      partPaymentEnabled?: boolean;
    },
  ) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    return this.businessService.updateBusinessProfile(id, profileData);
  }

  @Post('work-hours/:id')
  @InvalidateCache('businesses')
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
  @InvalidateCache('businesses')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'frontImage', maxCount: 1 },
        { name: 'backImage', maxCount: 1 },
        { name: 'facialImage', maxCount: 1 },
      ],
      {
        limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
      },
    ),
  )
  async uploadIdImages(
    @Param('id') id: string,
    @Body('idType') idType: string,
    @Body('existingFrontUrl') existingFrontUrl: string,
    @Body('existingBackUrl') existingBackUrl: string,
    @Body('existingFacialUrl') existingFacialUrl: string,
    @UploadedFiles()
    files: {
      frontImage?: any[];
      backImage?: any[];
      facialImage?: any[];
    },
  ) {
    // Less strict validation - just check that we have an ID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId is required');
    }

    // Debug logging to understand what we're receiving
    console.log('Controller received files keys:', Object.keys(files || {}));
    console.log('Controller received existingFrontUrl:', existingFrontUrl);
    console.log('Controller received existingBackUrl:', existingBackUrl);
    console.log('Controller received existingFacialUrl:', existingFacialUrl);

    let frontImage, backImage, facialImage;

    // Handle Front Image
    if (files?.frontImage && files.frontImage.length > 0) {
      frontImage = files.frontImage[0];
      console.log('Using uploaded front image');
    } else {
      frontImage = existingFrontUrl;
      console.log('Using existing front image URL');
    }

    // Handle Back Image
    if (files?.backImage && files.backImage.length > 0) {
      backImage = files.backImage[0];
      console.log('Using uploaded back image');
    } else {
      backImage = existingBackUrl;
      console.log('Using existing back image URL');
    }

    // Handle Facial Image
    if (files?.facialImage && files.facialImage.length > 0) {
      facialImage = files.facialImage[0];
      console.log('Using uploaded facial image');
    } else {
      facialImage = existingFacialUrl;
      console.log('Using existing facial image URL');
    }

    // Validate image formats if they are file objects
    const validateImageFile = (image: any, name: string) => {
      if (image && typeof image === 'object') {
        if (!image.buffer && !image.path && !image.uri) {
          throw new Error(
            `${name} file format not supported. Must have buffer, path, or uri property.`,
          );
        }
      }
    };

    validateImageFile(frontImage, 'Front image');
    validateImageFile(backImage, 'Back image');
    validateImageFile(facialImage, 'Facial image');

    return this.businessService.uploadIdImages(
      id,
      idType,
      frontImage,
      backImage,
      facialImage,
    );
  }

  @Post('bank-details/:id')
  @InvalidateCache('businesses')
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
  @InvalidateCache('businesses')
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
  @InvalidateCache('businesses')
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
  @InvalidateCache('businesses')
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

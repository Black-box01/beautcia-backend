import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { BusinessService } from './business.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Multer } from 'multer';

@Controller('businesses')
@UseGuards(JwtAuthGuard)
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

  @Post('profile/:id')
  async updateBusinessProfile(
    @Param('id') id: string,
    @Body() profileData: {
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
    }
  ) {
    return this.businessService.updateBusinessProfile(id, profileData);
  }

  @Post('work-hours/:id')
  async setWorkHours(
    @Param('id') id: string,
    @Body() workHours: { [day: string]: { open: string; close: string } }
  ) {
    // Validate that id is a valid UUID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId must be a UUID');
    }
    
    // Additional UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) {
      throw new Error('businessId must be a valid UUID');
    }
    
    return this.businessService.setWorkHours(id, workHours);
  }

  @Get('work-hours/:id')
  async getWorkHours(@Param('id') id: string) {
    // Validate that id is a valid UUID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId must be a UUID');
    }
    
    // Additional UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) {
      throw new Error('businessId must be a valid UUID');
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
    @UploadedFiles() images: Array<any>
  ) {
    // Validate that id is a valid UUID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId must be a UUID');
    }
    
    // Additional UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) {
      throw new Error('businessId must be a valid UUID');
    }
    
    // Debug logging to understand what we're receiving
    console.log('Controller received images:', images);
    console.log('Controller received existingFrontUrl:', existingFrontUrl);
    console.log('Controller received existingBackUrl:', existingBackUrl);
    console.log('Controller received existingFacialUrl:', existingFacialUrl);
    
    // Handle the case where we might have existing images
    let frontImage, backImage, facialImage;
    
    // Process images based on what we received
    if (images && images.length > 0) {
      // Filter out any null/undefined values from the images array
      const validImages = images.filter(img => img !== null && img !== undefined);
      console.log('Valid images after filtering:', validImages);
      
      // Map the uploaded images to the correct positions
      // We need to determine which images are which based on what we already have
      if (existingFrontUrl && existingBackUrl) {
        // We already have front and back images, so any uploaded image is likely the facial verification
        frontImage = existingFrontUrl;
        backImage = existingBackUrl;
        facialImage = validImages[0] || existingFacialUrl;
        console.log('Mapping: Using existing front/back, uploaded image as facial');
      } else {
        // We're uploading new front/back images
        frontImage = validImages[0] || existingFrontUrl;
        backImage = validImages[1] || existingBackUrl;
        facialImage = validImages[2] || existingFacialUrl;
        console.log('Mapping: Using uploaded images with fallbacks');
      }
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
    
    return this.businessService.uploadIdImages(id, idType, frontImage, backImage, facialImage);
  }

  @Post('bank-details/:id')
  async updateBankDetails(
    @Param('id') id: string,
    @Body() bankDetails: {
      accountName?: string;
      accountNumber?: string;
      bankName?: string;
    }
  ) {
    // Validate that id is a valid UUID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId must be a UUID');
    }
    
    // Additional UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) {
      throw new Error('businessId must be a valid UUID');
    }
    
    return this.businessService.updateBusinessProfile(id, bankDetails);
  }

  @Post('gallery/:id')
  async updateGallery(
    @Param('id') id: string,
    @Body() galleryData: {
      galleryImages?: string[];
    }
  ) {
    // Validate that id is a valid UUID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId must be a UUID');
    }
    
    // Additional UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) {
      throw new Error('businessId must be a valid UUID');
    }
    
    return this.businessService.updateBusinessProfile(id, galleryData);
  }

  @Post('gallery-upload/:id')
  @UseInterceptors(FilesInterceptor('images', 10)) // Allow up to 10 images
  async uploadGalleryImages(
    @Param('id') id: string,
    @UploadedFiles() images: Array<any>
  ) {
    // Validate that id is a valid UUID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId must be a UUID');
    }
    
    // Additional UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) {
      throw new Error('businessId must be a valid UUID');
    }
    
    if (!images || images.length === 0) {
      throw new Error('At least one image is required');
    }
    
    // Upload images to Cloudinary
    const uploadResults = await Promise.all(
      images.map(image => this.businessService.uploadGalleryImage(image))
    );
    
    // Get current gallery images
    const currentBusiness = await this.businessService.findOne(id);
    const currentGallery = currentBusiness.galleryImages || [];
    
    // Combine current and new images
    const updatedGallery = [...currentGallery, ...uploadResults.map(result => result.url)];
    
    // Update business with new gallery images
    return this.businessService.updateBusinessProfile(id, { galleryImages: updatedGallery });
  }

  @Post('gallery-delete/:id')
  async deleteGalleryImage(
    @Param('id') id: string,
    @Body() deleteData: {
      imageUrl: string;
    }
  ) {
    // Validate that id is a valid UUID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId must be a UUID');
    }
    
    // Additional UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) {
      throw new Error('businessId must be a valid UUID');
    }
    
    if (!deleteData.imageUrl) {
      throw new Error('Image URL is required');
    }
    
    // Get current gallery images
    const currentBusiness = await this.businessService.findOne(id);
    const currentGallery = currentBusiness.galleryImages || [];
    
    // Filter out the image to be deleted
    const updatedGallery = currentGallery.filter(url => url !== deleteData.imageUrl);
    
    // Delete image from Cloudinary
    await this.businessService.deleteGalleryImage(deleteData.imageUrl);
    
    // Update business with new gallery images
    return this.businessService.updateBusinessProfile(id, { galleryImages: updatedGallery });
  }

  @Get('withdrawals/:id')
  async getBusinessWithdrawals(@Param('id') id: string) {
    // Validate that id is a valid UUID
    if (!id || typeof id !== 'string' || id.length === 0) {
      throw new Error('businessId must be a UUID');
    }
    
    // Additional UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) {
      throw new Error('businessId must be a valid UUID');
    }
    
    return this.businessService.getBusinessWithdrawals(id);
  }
}
import {
  Controller,
  Post,
  UseInterceptors,
  UploadedFile,
  Body,
  Request,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ImagesService } from '../images/images.service';
import { CloudinaryService } from './cloudinary.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('cloudinary')
export class CloudinaryController {
  constructor(
    private readonly imagesService: ImagesService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  @Post('image')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('image'))
  async uploadImage(
    @UploadedFile() file: any,
    @Body('type') type: string,
    @Body('id') id: string,
    @Body('resourceType') resourceType: string,
    @Request() req,
  ) {
    const rt: 'image' | 'video' | 'raw' =
      resourceType === 'video' || resourceType === 'raw'
        ? resourceType
        : 'image';

    // Upload to Cloudinary (images, videos, and audio all supported)
    const uploadResult = await this.cloudinaryService.uploadImage(file, rt);

    // If type and id are provided, associate the image with the entity
    if (type && id) {
      switch (type) {
        case 'business':
          await this.imagesService.associateBusinessImage(
            id,
            req.user.userId,
            uploadResult.url,
          );
          break;
        case 'service':
          await this.imagesService.associateServiceImage(
            id,
            req.user.userId,
            uploadResult.url,
          );
          break;
        case 'staff':
          await this.imagesService.associateStaffImage(
            id,
            req.user.userId,
            uploadResult.url,
          );
          break;
        case 'blog':
        case 'testimonial':
        case 'faq':
        case 'content':
        case 'team':
          // Generic upload — no association needed, just return the URL
          break;
      }
    }

    return {
      url: uploadResult.url,
      public_id: uploadResult.public_id,
    };
  }
}

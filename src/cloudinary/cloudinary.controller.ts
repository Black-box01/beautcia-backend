import {
  Controller,
  Post,
  UseInterceptors,
  UploadedFile,
  Body,
  Request,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ImagesService } from '../images/images.service';

@Controller('cloudinary')
export class CloudinaryController {
  constructor(private readonly imagesService: ImagesService) {}

  @Post('image')
  @UseInterceptors(FileInterceptor('image'))
  async uploadImage(
    @UploadedFile() file: any,
    @Body('type') type: string,
    @Body('id') id: string,
    @Request() req,
  ) {
    // In a production environment, you would store the file and generate a URL
    // For now, we'll generate a mock URL
    const imageUrl = `http://localhost:3001/images/${file.originalname}`;
    
    // If type and id are provided, associate the image with the entity
    if (type && id) {
      switch (type) {
        case 'business':
          await this.imagesService.associateBusinessImage(id, req.user.userId, imageUrl);
          break;
        case 'service':
          await this.imagesService.associateServiceImage(id, req.user.userId, imageUrl);
          break;
        case 'staff':
          await this.imagesService.associateStaffImage(id, req.user.userId, imageUrl);
          break;
      }
      // In a more complete implementation, you would associate the image here
      // For now, we'll just return the image data
    }

    return {
      url: imageUrl,
      public_id: file.originalname,
    };
  }
}
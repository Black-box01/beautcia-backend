import { Module } from '@nestjs/common';
import { CloudinaryController } from './cloudinary.controller';
import { CloudinaryService } from './cloudinary.service';
import { ImagesService } from '../images/images.service';
import { ImagesModule } from '../images/images.module';

@Module({
  imports: [ImagesModule],
  controllers: [CloudinaryController],
  providers: [CloudinaryService, ImagesService],
  exports: [CloudinaryService, ImagesService],
})
export class CloudinaryModule {}
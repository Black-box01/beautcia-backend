import { Module } from '@nestjs/common';
import { CloudinaryController } from './cloudinary.controller';
import { ImagesService } from '../images/images.service';
import { ImagesModule } from '../images/images.module';

@Module({
  imports: [ImagesModule],
  controllers: [CloudinaryController],
  providers: [ImagesService],
  exports: [ImagesService],
})
export class CloudinaryModule {}
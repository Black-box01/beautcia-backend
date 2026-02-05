import { Module } from '@nestjs/common';
import { ImagesService } from './images.service';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  providers: [ImagesService],
  exports: [ImagesService],
})
export class ImagesModule {}

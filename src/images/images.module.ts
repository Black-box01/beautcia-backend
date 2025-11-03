import { Module } from '@nestjs/common';
import { ImagesService } from './images.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [ImagesService],
  exports: [ImagesService],
})
export class ImagesModule {}
import { Module } from '@nestjs/common';
import { StaffService } from '.';
import { StaffController } from '.';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [StaffController],
  providers: [StaffService],
  exports: [StaffService],
})
export class StaffModule {}
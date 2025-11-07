import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { BusinessService } from '.';
import { BusinessController } from '.';

@Module({
  imports: [DatabaseModule],
  controllers: [BusinessController],
  providers: [BusinessService],
  exports: [BusinessService],
})
export class BusinessModule {}
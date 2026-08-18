import { Module } from '@nestjs/common';
import { VisitorAnalyticsController } from './visitor-analytics.controller';
import { VisitorAnalyticsService } from './visitor-analytics.service';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [VisitorAnalyticsController],
  providers: [VisitorAnalyticsService],
  exports: [VisitorAnalyticsService],
})
export class VisitorAnalyticsModule {}

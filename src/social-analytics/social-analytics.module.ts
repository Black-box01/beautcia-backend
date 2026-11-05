import { Module } from '@nestjs/common';
import { SocialAnalyticsController } from './social-analytics.controller';
import { SocialAnalyticsService } from './social-analytics.service';
import { AppConversionService } from './app-conversion.service';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [SocialAnalyticsController],
  providers: [SocialAnalyticsService, AppConversionService],
  exports: [SocialAnalyticsService, AppConversionService],
})
export class SocialAnalyticsModule {}

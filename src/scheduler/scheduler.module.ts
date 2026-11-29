import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { SchedulerService } from './scheduler.service';
import { DatabaseModule } from '../database/database.module';
import { EmailModule } from '../email/email.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlatformSettingsModule } from '../platform-settings/platform-settings.module';
import { BookingPaymentsModule } from '../booking-payments/booking-payments.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    DatabaseModule,
    EmailModule,
    NotificationsModule,
    PlatformSettingsModule,
    BookingPaymentsModule,
  ],
  providers: [SchedulerService],
  exports: [SchedulerService],
})
export class SchedulerModule {}

import { Module } from '@nestjs/common';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';
import { ReschedulingService } from './rescheduling.service';
import { DatabaseModule } from '../database/database.module';
import { EmailModule } from '../email/email.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlatformSettingsModule } from '../platform-settings/platform-settings.module';
import { BookingPaymentsModule } from '../booking-payments/booking-payments.module';

@Module({
  imports: [
    DatabaseModule,
    EmailModule,
    NotificationsModule,
    PlatformSettingsModule,
    BookingPaymentsModule,
  ],
  controllers: [BookingController],
  providers: [BookingService, ReschedulingService],
  exports: [BookingService, ReschedulingService],
})
export class BookingModule {}

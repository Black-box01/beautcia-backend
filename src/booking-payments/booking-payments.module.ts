import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlatformSettingsModule } from '../platform-settings/platform-settings.module';
import { BookingCheckoutService } from './booking-checkout.service';
import { BookingPaymentActionsController } from './booking-payment-actions.controller';
import { BookingPaymentQueryService } from './booking-payment-query.service';
import { BookingPaymentsController } from './booking-payments.controller';
import { BookingRefundService } from './booking-refund.service';
import { BookingSettlementService } from './booking-settlement.service';
import { FlutterwaveService } from './flutterwave.service';
import { PaymentRateLimitGuard } from './payment-rate-limit.guard';

@Module({
  imports: [DatabaseModule, NotificationsModule, PlatformSettingsModule],
  controllers: [BookingPaymentsController, BookingPaymentActionsController],
  providers: [
    BookingCheckoutService,
    BookingPaymentQueryService,
    BookingRefundService,
    BookingSettlementService,
    FlutterwaveService,
    PaymentRateLimitGuard,
  ],
  exports: [
    BookingCheckoutService,
    BookingPaymentQueryService,
    BookingRefundService,
    BookingSettlementService,
    FlutterwaveService,
  ],
})
export class BookingPaymentsModule {}

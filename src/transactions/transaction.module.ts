import { Module } from '@nestjs/common';
import { TransactionService } from './transaction.service';
import { TransactionController } from './transaction.controller';
import { DatabaseModule } from '../database/database.module';
import { BookingPaymentsModule } from '../booking-payments/booking-payments.module';

@Module({
  imports: [DatabaseModule, BookingPaymentsModule],
  controllers: [TransactionController],
  providers: [TransactionService],
  exports: [TransactionService],
})
export class TransactionModule {}

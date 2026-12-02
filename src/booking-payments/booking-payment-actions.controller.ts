import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Query,
  Request,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BookingPaymentQueryService } from './booking-payment-query.service';
import { BookingRefundService } from './booking-refund.service';
import { BookingSettlementService } from './booking-settlement.service';
import {
  RecordDirectPaymentDto,
  RecordDirectRefundDto,
} from './dto/record-direct-payment.dto';
import { PaymentRateLimitGuard } from './payment-rate-limit.guard';

@Controller('bookings')
export class BookingPaymentActionsController {
  constructor(
    private readonly queryService: BookingPaymentQueryService,
    private readonly settlementService: BookingSettlementService,
    private readonly refundService: BookingRefundService,
  ) {}

  @Get(':id/cancellation-quote')
  @UseGuards(JwtAuthGuard, PaymentRateLimitGuard)
  getCancellationQuote(@Param('id') id: string, @Request() req) {
    return this.refundService.getCancellationQuote(
      id,
      req.user.userId,
      req.user.role,
    );
  }

  @Get(':id/available-slots')
  @UseGuards(JwtAuthGuard, PaymentRateLimitGuard)
  getAvailableSlots(@Param('id') businessId: string, @Query('date') date: string) {
    return this.queryService.getAvailableSlots(date, businessId);
  }

  @Get(':id/payments')
  @UseGuards(JwtAuthGuard, PaymentRateLimitGuard)
  getPayments(@Param('id') id: string, @Request() req) {
    return this.queryService.getBookingPayments(
      id,
      req.user.userId,
      req.user.role,
    );
  }

  @Put(':id/direct-payment')
  @UseGuards(JwtAuthGuard, PaymentRateLimitGuard)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  recordDirectPayment(
    @Param('id') id: string,
    @Body() dto: RecordDirectPaymentDto,
    @Request() req,
  ) {
    return this.settlementService.recordDirectPayment(id, dto, req.user);
  }

  @Put(':id/direct-refund')
  @UseGuards(JwtAuthGuard, PaymentRateLimitGuard)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  recordDirectRefund(
    @Param('id') id: string,
    @Body() dto: RecordDirectRefundDto,
    @Request() req,
  ) {
    return this.refundService.recordDirectRefund(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }
}

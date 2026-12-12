import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { BookingCheckoutService } from './booking-checkout.service';
import { BookingPaymentQueryService } from './booking-payment-query.service';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { VerifyCheckoutDto } from './dto/verify-checkout.dto';
import { PaymentRateLimitGuard } from './payment-rate-limit.guard';

@Controller('booking-payments')
export class BookingPaymentsController {
  constructor(
    private readonly checkoutService: BookingCheckoutService,
    private readonly queryService: BookingPaymentQueryService,
  ) {}

  @Post('checkouts')
  @UseGuards(JwtAuthGuard, RolesGuard, PaymentRateLimitGuard)
  @Roles('client')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  createCheckout(@Body() dto: CreateCheckoutDto, @Request() req) {
    return this.checkoutService.createCheckout(req.user.userId, dto);
  }

  @Post('checkouts/:id/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard, PaymentRateLimitGuard)
  @Roles('client')
  cancelCheckout(@Param('id') id: string, @Request() req) {
    return this.checkoutService.cancelCheckout(id, req.user);
  }

  @Get('checkouts/:id')
  @UseGuards(JwtAuthGuard, PaymentRateLimitGuard)
  getCheckout(@Param('id') id: string, @Request() req) {
    return this.checkoutService.getCheckout(id, req.user);
  }

  @Post('checkouts/:id/wallet')
  @UseGuards(JwtAuthGuard, RolesGuard, PaymentRateLimitGuard)
  @Roles('client')
  payWithWallet(@Param('id') id: string, @Request() req) {
    return this.checkoutService.payCheckoutWithWallet(id, req.user);
  }

  @Post('checkouts/:id/verify')
  @UseGuards(JwtAuthGuard, PaymentRateLimitGuard)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  verifyCheckout(
    @Param('id') id: string,
    @Body() dto: VerifyCheckoutDto,
    @Request() req,
  ) {
    return this.checkoutService.verifyCheckout(id, dto.transactionId, req.user);
  }

  @Post('flutterwave/webhook')
  @UseGuards(PaymentRateLimitGuard)
  webhook(
    @Headers('verif-hash') signature: string | undefined,
    @Body() payload: any,
  ) {
    return this.checkoutService.verifyWebhook(signature, payload);
  }

  @Get('records')
  @UseGuards(JwtAuthGuard, RolesGuard, PaymentRateLimitGuard)
  @Roles('admin', 'super_admin')
  listRecords(@Query() query: any) {
    return this.queryService.listRecords({
      kind: query.kind,
      status: query.status,
      bookingId: query.bookingId,
      businessId: query.businessId,
      clientId: query.clientId,
      pendingRefunds: query.pendingRefunds === 'true',
      outstandingBalances: query.outstandingBalances === 'true',
      feeDebt: query.feeDebt === 'true',
      from: query.from,
      to: query.to,
      page: Number(query.page) || 1,
      limit: Number(query.limit) || 25,
    });
  }

  @Get('businesses/:businessId/summary')
  @UseGuards(JwtAuthGuard, PaymentRateLimitGuard)
  getBusinessSummary(@Param('businessId') businessId: string, @Request() req) {
    return this.queryService.getBusinessSummary(
      businessId,
      req.user.userId,
      req.user.role,
    );
  }
}

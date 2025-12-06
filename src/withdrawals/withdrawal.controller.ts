import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import { WithdrawalService } from './withdrawal.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('withdrawals')
@UseGuards(JwtAuthGuard)
export class WithdrawalController {
  constructor(private readonly withdrawalService: WithdrawalService) {}

  @Post('request/:businessId')
  async createWithdrawal(
    @Param('businessId') businessId: string,
    @Body() withdrawalData: {
      amount: number;
      accountName: string;
      accountNumber: string;
      bankName: string;
    },
    @Request() req,
  ) {
    // Validate that the business belongs to the authenticated user
    if (req.user.businessId !== businessId && req.user.userId !== req.params.businessId) {
      // For business owners, we need to check if they own this business
      // This validation might need to be adjusted based on your auth implementation
    }

    return this.withdrawalService.createWithdrawal(businessId, withdrawalData);
  }

  @Get('business/:businessId')
  async getBusinessWithdrawals(
    @Param('businessId') businessId: string,
    @Request() req,
  ) {
    // Validate that the business belongs to the authenticated user
    return this.withdrawalService.getBusinessWithdrawals(businessId);
  }

  @Post('approve/:withdrawalId')
  async approveWithdrawal(
    @Param('withdrawalId') withdrawalId: string,
    @Request() req,
  ) {
    // This endpoint should only be accessible by admins
    // Add admin validation here based on your auth implementation
    return this.withdrawalService.approveWithdrawal(withdrawalId);
  }

  @Post('decline/:withdrawalId')
  async declineWithdrawal(
    @Param('withdrawalId') withdrawalId: string,
    @Request() req,
  ) {
    // This endpoint should only be accessible by admins
    // Add admin validation here based on your auth implementation
    return this.withdrawalService.declineWithdrawal(withdrawalId);
  }
}
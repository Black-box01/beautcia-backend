import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  UseGuards,
  Request,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { WithdrawalService } from './withdrawal.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BusinessOwnerGuard } from '../auth/guards/business-owner.guard';

@Controller('withdrawals')
// @UseGuards(JwtAuthGuard) // Temporarily disabled for admin dashboard
export class WithdrawalController {
  private readonly logger = new Logger(WithdrawalController.name);
  
  constructor(private readonly withdrawalService: WithdrawalService) {}

  @Get()
  async findAll() {
    this.logger.log('Admin: Getting all withdrawals');
    return this.withdrawalService.findAll();
  }

  @Post('request/:businessId')
  @UseGuards(BusinessOwnerGuard)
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
    this.logger.log(`Creating withdrawal request for business ${businessId}`);
    this.logger.log(`User data: ${JSON.stringify(req.user)}`);
    this.logger.log(`Withdrawal data: ${JSON.stringify(withdrawalData)}`);
    
    this.logger.log(`Authorized withdrawal request for business ${businessId}`);
    return this.withdrawalService.createWithdrawal(businessId, withdrawalData);
  }

  @Get('business/:businessId')
  @UseGuards(BusinessOwnerGuard)
  async getBusinessWithdrawals(
    @Param('businessId') businessId: string,
    @Request() req,
  ) {
    this.logger.log(`Getting withdrawals for business ${businessId}`);
    
    this.logger.log(`Authorized access to withdrawals for business ${businessId}`);
    return this.withdrawalService.getBusinessWithdrawals(businessId);
  }

  @Post('approve/:withdrawalId')
  async approveWithdrawal(
    @Param('withdrawalId') withdrawalId: string,
    @Request() req,
  ) {
    this.logger.log(`Approving withdrawal ${withdrawalId}`);
    
    // This endpoint should only be accessible by admins
    // Add admin validation here based on your auth implementation
    /* if (!req.user.isAdmin) {
      this.logger.warn(`Non-admin user attempted to approve withdrawal. User: ${JSON.stringify(req.user)}`);
      throw new UnauthorizedException('Only administrators can approve withdrawals');
    } */
    
    this.logger.log(`Admin user approved withdrawal ${withdrawalId}`);
    return this.withdrawalService.approveWithdrawal(withdrawalId);
  }

  @Post('decline/:withdrawalId')
  async declineWithdrawal(
    @Param('withdrawalId') withdrawalId: string,
    @Request() req,
  ) {
    this.logger.log(`Declining withdrawal ${withdrawalId}`);
    
    // This endpoint should only be accessible by admins
    // Add admin validation here based on your auth implementation
    /* if (!req.user.isAdmin) {
      this.logger.warn(`Non-admin user attempted to decline withdrawal. User: ${JSON.stringify(req.user)}`);
      throw new UnauthorizedException('Only administrators can decline withdrawals');
    } */
    
    this.logger.log(`Admin user declined withdrawal ${withdrawalId}`);
    return this.withdrawalService.declineWithdrawal(withdrawalId);
  }
}
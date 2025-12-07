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

@Controller('withdrawals')
@UseGuards(JwtAuthGuard)
export class WithdrawalController {
  private readonly logger = new Logger(WithdrawalController.name);
  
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
    this.logger.log(`Creating withdrawal request for business ${businessId}`);
    this.logger.log(`User data: ${JSON.stringify(req.user)}`);
    
    // Validate that the business belongs to the authenticated user
    if (req.user.businessId !== businessId) {
      this.logger.warn(`Unauthorized withdrawal request. User businessId: ${req.user.businessId}, Requested businessId: ${businessId}`);
      throw new UnauthorizedException('You are not authorized to create a withdrawal for this business');
    }

    this.logger.log(`Authorized withdrawal request for business ${businessId}`);
    return this.withdrawalService.createWithdrawal(businessId, withdrawalData);
  }

  @Get('business/:businessId')
  async getBusinessWithdrawals(
    @Param('businessId') businessId: string,
    @Request() req,
  ) {
    this.logger.log(`Getting withdrawals for business ${businessId}`);
    
    // Validate that the business belongs to the authenticated user
    if (req.user.businessId !== businessId && !req.user.isAdmin) {
      this.logger.warn(`Unauthorized access to withdrawals. User businessId: ${req.user.businessId}, isAdmin: ${req.user.isAdmin}`);
      throw new UnauthorizedException('You are not authorized to view withdrawals for this business');
    }
    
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
    if (!req.user.isAdmin) {
      this.logger.warn(`Non-admin user attempted to approve withdrawal. User: ${JSON.stringify(req.user)}`);
      throw new UnauthorizedException('Only administrators can approve withdrawals');
    }
    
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
    if (!req.user.isAdmin) {
      this.logger.warn(`Non-admin user attempted to decline withdrawal. User: ${JSON.stringify(req.user)}`);
      throw new UnauthorizedException('Only administrators can decline withdrawals');
    }
    
    this.logger.log(`Admin user declined withdrawal ${withdrawalId}`);
    return this.withdrawalService.declineWithdrawal(withdrawalId);
  }
}
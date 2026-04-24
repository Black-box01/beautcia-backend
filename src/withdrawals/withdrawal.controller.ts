import {
  Controller,
  Post,
  Get,
  Put,
  Param,
  Body,
  UseGuards,
  Request,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { WithdrawalService } from './withdrawal.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { BusinessOwnerGuard } from '../auth/guards/business-owner.guard';

@Controller('withdrawals')
export class WithdrawalController {
  private readonly logger = new Logger(WithdrawalController.name);

  constructor(private readonly withdrawalService: WithdrawalService) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  async findAll(@Request() req) {
    const userRole = req.user.role?.toLowerCase() || '';
    if (!['admin', 'super_admin'].includes(userRole)) {
      throw new ForbiddenException('Admin access required');
    }
    this.logger.log('Admin: Getting all withdrawals');
    return this.withdrawalService.findAll();
  }

  @Post('request/:businessId')
  @UseGuards(JwtAuthGuard, BusinessOwnerGuard)
  async createWithdrawal(
    @Param('businessId') businessId: string,
    @Body()
    withdrawalData: {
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
  @UseGuards(JwtAuthGuard, BusinessOwnerGuard)
  async getBusinessWithdrawals(
    @Param('businessId') businessId: string,
    @Request() req,
  ) {
    this.logger.log(`Getting withdrawals for business ${businessId}`);

    this.logger.log(
      `Authorized access to withdrawals for business ${businessId}`,
    );
    return this.withdrawalService.getBusinessWithdrawals(businessId);
  }

  @Post('approve/:withdrawalId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  async approveWithdrawal(
    @Param('withdrawalId') withdrawalId: string,
    @Request() req,
  ) {
    this.logger.log(`Approving withdrawal ${withdrawalId}`);

    const userRole = req.user.role?.toLowerCase() || '';
    if (userRole !== 'super_admin') {
      this.logger.warn(
        `Non-super admin user attempted to approve withdrawal. User: ${JSON.stringify(
          req.user,
        )}`,
      );
      throw new ForbiddenException(
        'Only super administrators can approve withdrawals',
      );
    }

    this.logger.log(`Admin user approved withdrawal ${withdrawalId}`);
    return this.withdrawalService.approveWithdrawal(withdrawalId);
  }

  @Post('decline/:withdrawalId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  async declineWithdrawal(
    @Param('withdrawalId') withdrawalId: string,
    @Request() req,
  ) {
    const userRole = req.user.role?.toLowerCase() || '';
    if (userRole !== 'super_admin') {
      this.logger.warn(
        `Non-super admin user attempted to decline withdrawal. User: ${JSON.stringify(
          req.user,
        )}`,
      );
      throw new ForbiddenException(
        'Only super administrators can decline withdrawals',
      );
    }

    this.logger.log(`Declining withdrawal ${withdrawalId}`);

    this.logger.log(`Admin user declined withdrawal ${withdrawalId}`);
    return this.withdrawalService.declineWithdrawal(withdrawalId);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  async updateWithdrawal(
    @Param('id') id: string,
    @Body() data: any,
    @Request() req,
  ) {
    const userRole = req.user.role?.toLowerCase() || '';
    if (userRole !== 'super_admin') {
      this.logger.warn(
        `Non-super admin user attempted to update withdrawal. User: ${JSON.stringify(
          req.user,
        )}`,
      );
      throw new ForbiddenException(
        'Only super administrators can update withdrawals',
      );
    }
    return this.withdrawalService.update(id, data);
  }
}

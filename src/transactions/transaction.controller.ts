import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Request,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { TransactionService } from './transaction.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('transactions')
@UseGuards(JwtAuthGuard)
export class TransactionController {
  private readonly logger = new Logger(TransactionController.name);

  constructor(private readonly transactionService: TransactionService) {}

  @Post('add-funds')
  async addFunds(
    @Request() req,
    @Body('amount') amount: number
  ) {
    this.logger.log(`Add funds request received for user ${req.user.userId}. Amount: ${amount}`);

    // Validate amount
    if (!amount || typeof amount !== 'number' || amount <= 0) {
      throw new BadRequestException('Amount must be a positive number');
    }

    try {
      const result = await this.transactionService.addUserBalance(req.user.userId, amount);
      return result;
    } catch (error) {
      this.logger.error('Error adding funds:', error);
      throw error;
    }
  }

  @Get('history')
  async getTransactionHistory(@Request() req) {
    this.logger.log(`Transaction history request received for user ${req.user.userId}`);
    
    try {
      const transactions = await this.transactionService.getUserTransactions(req.user.userId);
      return { transactions };
    } catch (error) {
      this.logger.error('Error fetching transaction history:', error);
      throw error;
    }
  }
}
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
import { DatabaseService } from '../database/database.service';

@Controller('transactions')
export class TransactionController {
  private readonly logger = new Logger(TransactionController.name);

  constructor(
    private readonly transactionService: TransactionService,
    private readonly databaseService: DatabaseService,
  ) {}

  // Admin endpoint - get ALL transactions without restrictions
  @Get()
  async getAllTransactions() {
    const transactions = await this.databaseService.query(
      `SELECT t.*, u.name as "userName", u.email as "userEmail"
       FROM "Transaction" t
       LEFT JOIN "User" u ON t."userId" = u.id
       ORDER BY t."createdAt" DESC`,
    );
    return transactions;
  }

  @Post('add-funds')
  @UseGuards(JwtAuthGuard)
  async addFunds(@Request() req, @Body('amount') amount: number) {
    this.logger.log(
      `Add funds request received for user ${req.user?.userId}. Amount: ${amount}`,
    );

    // Get user ID from JWT or allow unauthenticated requests
    const userId = req.user?.userId;

    if (!userId) {
      throw new BadRequestException('User authentication required');
    }

    // Validate amount
    if (!amount || typeof amount !== 'number' || amount <= 0) {
      throw new BadRequestException('Amount must be a positive number');
    }

    try {
      const result = await this.transactionService.addUserBalance(
        userId,
        amount,
      );
      return result;
    } catch (error) {
      this.logger.error('Error adding funds:', error);
      throw error;
    }
  }

  @Get('history')
  @UseGuards(JwtAuthGuard)
  async getTransactionHistory(@Request() req) {
    this.logger.log(
      `Transaction history request received for user ${req.user?.userId}`,
    );

    const userId = req.user?.userId;

    if (!userId) {
      throw new BadRequestException('User authentication required');
    }

    try {
      const transactions =
        await this.transactionService.getUserTransactions(userId);
      return { transactions };
    } catch (error) {
      this.logger.error('Error fetching transaction history:', error);
      throw error;
    }
  }

  // Admin endpoint - create a transaction for any user
  @Post('admin')
  async adminCreateTransaction(
    @Body()
    body: {
      userId: string;
      amount: number;
      type: string;
      description?: string;
      status?: string;
    },
  ) {
    this.logger.log(
      `Admin creating transaction for user ${body.userId}. Amount: ${body.amount}, Type: ${body.type}`,
    );

    if (!body.userId || !body.amount || body.amount <= 0) {
      throw new BadRequestException(
        'Valid userId and positive amount are required',
      );
    }

    const result = await this.transactionService.adminCreateTransaction(body);
    return result;
  }
}

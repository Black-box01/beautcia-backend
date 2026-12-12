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
import { FlutterwaveService } from '../booking-payments/flutterwave.service';

@Controller('transactions')
export class TransactionController {
  private readonly logger = new Logger(TransactionController.name);

  constructor(
    private readonly transactionService: TransactionService,
    private readonly databaseService: DatabaseService,
    private readonly flutterwaveService: FlutterwaveService,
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
  async addFunds(
    @Request() req,
    @Body() body: { amount?: number; transactionId?: string | number },
  ) {
    const userId = req.user?.userId;
    const amount = Number(body?.amount);
    this.logger.log(
      `Add funds request received for user ${userId}. Amount: ${amount}`,
    );

    if (!userId) {
      throw new BadRequestException('User authentication required');
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Amount must be a positive number');
    }

    const transactionId =
      body?.transactionId == null ? '' : String(body.transactionId).trim();
    const isProduction = process.env.NODE_ENV === 'production';

    // Local development may not have a Flutterwave test secret configured.
    // Production must always verify the charge before crediting a wallet.
    if (!transactionId && !isProduction) {
      return this.transactionService.addUserBalance(userId, amount);
    }
    if (!transactionId) {
      throw new BadRequestException('Flutterwave transaction id is required');
    }

    try {
      if (isProduction) {
        const verified =
          await this.flutterwaveService.verifyTransaction(transactionId);
        if (verified.status !== 'successful') {
          throw new BadRequestException(
            'Flutterwave transaction is not successful',
          );
        }
        if (verified.currency !== 'NGN') {
          throw new BadRequestException(
            'Flutterwave transaction currency must be NGN',
          );
        }
        if (
          Math.round(Number(verified.amount) * 100) !== Math.round(amount * 100)
        ) {
          throw new BadRequestException(
            'Flutterwave amount does not match the wallet top-up',
          );
        }
        if (!verified.reference.startsWith('add_funds_')) {
          throw new BadRequestException(
            'Flutterwave transaction is not a wallet top-up',
          );
        }
        if (verified.customerEmail) {
          const users = await this.databaseService.query(
            'SELECT email FROM "User" WHERE id = $1',
            [userId],
          );
          const accountEmail = users[0]?.email;
          if (
            accountEmail &&
            accountEmail.toLowerCase() !== verified.customerEmail.toLowerCase()
          ) {
            throw new BadRequestException(
              'Flutterwave transaction does not belong to this account',
            );
          }
        }
        return this.transactionService.addVerifiedUserBalance(
          userId,
          amount,
          transactionId,
          verified.reference,
        );
      }

      return this.transactionService.addVerifiedUserBalance(
        userId,
        amount,
        transactionId,
        'development',
      );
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

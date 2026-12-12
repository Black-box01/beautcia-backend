import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class TransactionService {
  private readonly logger = new Logger(TransactionService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Add funds to user balance
   * @param userId - The ID of the user
   * @param amount - The amount to add to the balance
   * @returns The updated user object
   */
  async addUserBalance(userId: string, amount: number) {
    this.logger.log(
      `Adding funds to user ${userId} balance. Amount: ${amount}`,
    );

    // Less strict validation - just check that we have an ID
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId is required');
    }

    if (typeof amount !== 'number' || amount <= 0) {
      throw new Error('Amount must be a positive number');
    }

    // Start transaction
    this.logger.log('Starting database transaction');
    await this.databaseService.beginTransaction();

    try {
      // Update user balance
      this.logger.log('Updating user balance');
      const users = await this.databaseService.query(
        `UPDATE "User" 
         SET balance = COALESCE(balance, 0) + $1, "updatedAt" = NOW() 
         WHERE id = $2 
         RETURNING id, email, name, role, balance`,
        [amount, userId],
      );

      if (users.length === 0) {
        throw new Error('User not found');
      }

      const updatedUser = users[0];

      // Record the transaction
      this.logger.log('Recording transaction');
      const transactions = await this.databaseService.query(
        `INSERT INTO "Transaction" ("userId", "amount", "type", "status", "description", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
         RETURNING *`,
        [userId, amount, 'credit', 'completed', `Added ₦${amount} to balance`],
      );

      this.logger.log(`Transaction recorded with ID: ${transactions[0].id}`);

      // Commit transaction
      this.logger.log('Committing transaction');
      await this.databaseService.commitTransaction();

      this.logger.log(`Successfully added funds to user ${userId} balance`);
      return {
        success: true,
        user: updatedUser,
        transaction: transactions[0],
      };
    } catch (error) {
      this.logger.error('Error adding funds to user balance:', error);
      // Rollback transaction on error
      this.logger.log('Rolling back transaction');
      await this.databaseService.rollbackTransaction();
      throw error;
    }
  }

  /**
   * Credit a wallet top-up that has already been verified with Flutterwave.
   * The provider transaction id is used as the ledger id, making retries
   * idempotent and preventing a successful charge from being credited twice.
   */
  async addVerifiedUserBalance(
    userId: string,
    amount: number,
    transactionId: string,
    providerReference: string,
  ) {
    const ledgerId = `transaction_topup_${transactionId}`;
    await this.databaseService.beginTransaction();
    try {
      await this.databaseService.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`wallet-topup:${transactionId}`],
      );

      const existing = await this.databaseService.query(
        'SELECT * FROM "Transaction" WHERE id = $1',
        [ledgerId],
      );
      const users = await this.databaseService.query(
        'SELECT id, email, name, role, balance FROM "User" WHERE id = $1',
        [userId],
      );
      if (users.length === 0) {
        throw new Error('User not found');
      }

      if (existing.length > 0) {
        await this.databaseService.commitTransaction();
        return {
          success: true,
          duplicate: true,
          user: users[0],
          transaction: existing[0],
        };
      }

      const updatedUsers = await this.databaseService.query(
        `UPDATE "User"
         SET balance = COALESCE(balance, 0) + $1, "updatedAt" = NOW()
         WHERE id = $2
         RETURNING id, email, name, role, balance`,
        [amount, userId],
      );
      const transactions = await this.databaseService.query(
        `INSERT INTO "Transaction"
           (id, "userId", amount, type, status, description, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 'credit', 'completed', $4, NOW(), NOW())
         RETURNING *`,
        [
          ledgerId,
          userId,
          amount,
          `Wallet top-up via Flutterwave (ref: ${providerReference})`,
        ],
      );

      await this.databaseService.commitTransaction();
      return {
        success: true,
        user: updatedUsers[0],
        transaction: transactions[0],
      };
    } catch (error) {
      await this.databaseService.rollbackTransaction();
      throw error;
    }
  }

  /**
   * Get user transaction history
   * @param userId - The ID of the user
   * @returns Array of transactions for the user
   */
  async getUserTransactions(userId: string, limit: number = 10) {
    this.logger.log(`Fetching transaction history for user ${userId}`);

    // Less strict validation - just check that we have an ID
    if (!userId || typeof userId !== 'string' || userId.length === 0) {
      throw new Error('userId is required');
    }

    const transactions = await this.databaseService.query(
      `SELECT * FROM "Transaction" 
       WHERE "userId" = $1 
       ORDER BY "createdAt" DESC 
       LIMIT $2`,
      [userId, limit],
    );

    return transactions;
  }

  /**
   * Admin: Create a transaction for any user
   */
  async adminCreateTransaction(body: {
    userId: string;
    amount: number;
    type: string;
    description?: string;
    status?: string;
  }) {
    const { userId, amount, type, description, status } = body;

    // Verify user exists
    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [userId],
    );
    if (users.length === 0) {
      throw new Error('User not found');
    }

    // If it's a credit type, also update user balance
    if (type === 'credit') {
      await this.databaseService.query(
        `UPDATE "User" SET balance = COALESCE(balance, 0) + $1, "updatedAt" = NOW() WHERE id = $2`,
        [amount, userId],
      );
    } else if (type === 'debit') {
      await this.databaseService.query(
        `UPDATE "User" SET balance = GREATEST(COALESCE(balance, 0) - $1, 0), "updatedAt" = NOW() WHERE id = $2`,
        [amount, userId],
      );
    }

    const transactions = await this.databaseService.query(
      `INSERT INTO "Transaction" (id, "userId", "amount", "type", "status", "description", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
       RETURNING *`,
      [
        (await import('uuid')).v4(),
        userId,
        amount,
        type,
        status || 'completed',
        description || `Admin ${type}: ₦${amount}`,
      ],
    );

    return {
      success: true,
      transaction: transactions[0],
    };
  }
}

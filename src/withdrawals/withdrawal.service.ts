import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class WithdrawalService {
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Create a new withdrawal request
   */
  async createWithdrawal(businessId: string, withdrawalData: {
    amount: number;
    accountName: string;
    accountNumber: string;
    bankName: string;
  }) {
    // Validate business exists
    const business = await this.databaseService.query(
      'SELECT id, balance FROM "Business" WHERE id = $1',
      [businessId]
    );

    if (business.length === 0) {
      throw new NotFoundException(`Business with ID ${businessId} not found`);
    }

    const businessBalance = business[0].balance || 0;

    // Check if business has sufficient balance
    if (businessBalance < withdrawalData.amount) {
      throw new Error('Insufficient balance for withdrawal');
    }

    // Create withdrawal record
    const withdrawal = await this.databaseService.query(
      `INSERT INTO "Withdrawal" ("businessId", "amount", "accountName", "accountNumber", "bankName", "status", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
       RETURNING *`,
      [businessId, withdrawalData.amount, withdrawalData.accountName, withdrawalData.accountNumber, withdrawalData.bankName, 'pending']
    );

    return withdrawal[0];
  }

  /**
   * Get all withdrawals for a business
   */
  async getBusinessWithdrawals(businessId: string) {
    const withdrawals = await this.databaseService.query(
      'SELECT * FROM "Withdrawal" WHERE "businessId" = $1 ORDER BY "createdAt" DESC',
      [businessId]
    );

    return withdrawals;
  }

  /**
   * Get withdrawal by ID
   */
  async getWithdrawalById(withdrawalId: string) {
    const withdrawals = await this.databaseService.query(
      'SELECT * FROM "Withdrawal" WHERE id = $1',
      [withdrawalId]
    );

    if (withdrawals.length === 0) {
      throw new NotFoundException(`Withdrawal with ID ${withdrawalId} not found`);
    }

    return withdrawals[0];
  }

  /**
   * Approve a withdrawal and deduct balance from business
   */
  async approveWithdrawal(withdrawalId: string) {
    // Get withdrawal details
    const withdrawal = await this.getWithdrawalById(withdrawalId);
    
    if (withdrawal.status !== 'pending') {
      throw new Error('Withdrawal is not in pending status');
    }

    // Start transaction
    await this.databaseService.query('BEGIN');

    try {
      // Update withdrawal status to approved
      const updatedWithdrawal = await this.databaseService.query(
        `UPDATE "Withdrawal" 
         SET status = $1, "updatedAt" = NOW() 
         WHERE id = $2 
         RETURNING *`,
        ['approved', withdrawalId]
      );

      // Deduct amount from business balance
      await this.databaseService.query(
        `UPDATE "Business" 
         SET balance = balance - $1 
         WHERE id = $2`,
        [withdrawal.amount, withdrawal.businessId]
      );

      // Commit transaction
      await this.databaseService.query('COMMIT');

      return updatedWithdrawal[0];
    } catch (error) {
      // Rollback transaction on error
      await this.databaseService.query('ROLLBACK');
      throw error;
    }
  }

  /**
   * Decline a withdrawal and return funds to business balance
   */
  async declineWithdrawal(withdrawalId: string) {
    // Get withdrawal details
    const withdrawal = await this.getWithdrawalById(withdrawalId);
    
    if (withdrawal.status !== 'pending') {
      throw new Error('Withdrawal is not in pending status');
    }

    // Start transaction
    await this.databaseService.query('BEGIN');

    try {
      // Update withdrawal status to declined
      const updatedWithdrawal = await this.databaseService.query(
        `UPDATE "Withdrawal" 
         SET status = $1, "updatedAt" = NOW() 
         WHERE id = $2 
         RETURNING *`,
        ['declined', withdrawalId]
      );

      // Return amount to business balance
      await this.databaseService.query(
        `UPDATE "Business" 
         SET balance = balance + $1 
         WHERE id = $2`,
        [withdrawal.amount, withdrawal.businessId]
      );

      // Commit transaction
      await this.databaseService.query('COMMIT');

      return updatedWithdrawal[0];
    } catch (error) {
      // Rollback transaction on error
      await this.databaseService.query('ROLLBACK');
      throw error;
    }
  }
}
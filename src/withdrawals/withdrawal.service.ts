import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class WithdrawalService {
  private readonly logger = new Logger(WithdrawalService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Get all withdrawals for admin
   */
  async findAll() {
    this.logger.log('Getting all withdrawals for admin');
    const withdrawals = await this.databaseService.query(
      `SELECT w.*, b.name as "businessName", b.balance as "businessBalance", b.email as "businessEmail", b.id as "businessId"
       FROM "Withdrawal" w
       JOIN "Business" b ON w."businessId" = b.id
       ORDER BY w."createdAt" DESC`,
    );

    return withdrawals.map((w) => ({
      ...w,
      business: {
        name: w.businessName,
        balance: w.businessBalance ?? 0,
        email: w.businessEmail,
        id: w.businessId,
      },
    }));
  }

  /**
   * Create a new withdrawal request
   */
  async createWithdrawal(
    businessId: string,
    withdrawalData: {
      amount: number;
      accountName: string;
      accountNumber: string;
      bankName: string;
    },
  ) {
    this.logger.log(
      `Creating withdrawal for business ${businessId} with amount ${withdrawalData.amount}`,
    );
    this.logger.log(
      `Withdrawal data: ${JSON.stringify(withdrawalData)}`,
    );

    try {
      // Validate business exists
      this.logger.log(`Validating business ${businessId} exists`);
      const business = await this.databaseService.query(
        'SELECT id, balance FROM "Business" WHERE id = $1',
        [businessId],
      );

      if (business.length === 0) {
        this.logger.warn(`Business with ID ${businessId} not found`);
        throw new NotFoundException(`Business with ID ${businessId} not found`);
      }

      const businessBalance = business[0].balance || 0;
      this.logger.log(`Business balance: ${businessBalance}`);

      // Check if business has sufficient balance
      if (businessBalance < withdrawalData.amount) {
        this.logger.warn(
          `Insufficient balance for withdrawal. Balance: ${businessBalance}, Requested: ${withdrawalData.amount}`,
        );
        throw new Error('Insufficient balance for withdrawal');
      }

      // Start transaction
      this.logger.log('Starting database transaction');
      await this.databaseService.beginTransaction();

      try {
        this.logger.log('Creating withdrawal record');
        // Create withdrawal record
        const withdrawal = await this.databaseService.query(
          `INSERT INTO "Withdrawal" ("businessId", "amount", "accountName", "accountNumber", "bankName", "status", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
           RETURNING *`,
          [
            businessId,
            withdrawalData.amount,
            withdrawalData.accountName,
            withdrawalData.accountNumber,
            withdrawalData.bankName,
            'pending',
          ],
        );

        this.logger.log(`Withdrawal record created with ID: ${withdrawal[0].id}`);

        this.logger.log('Updating business balance');
        // Reserve amount by deducting from business balance
        await this.databaseService.query(
          `UPDATE "Business" 
           SET balance = balance - $1 
           WHERE id = $2`,
          [withdrawalData.amount, businessId],
        );

        this.logger.log('Business balance updated successfully');

        // Commit transaction
        this.logger.log('Committing transaction');
        await this.databaseService.commitTransaction();

        this.logger.log('Withdrawal created successfully');
        return withdrawal[0];
      } catch (error) {
        this.logger.error('Error in transaction, rolling back:', error);
        this.logger.error('Error stack:', error.stack);
        // Rollback transaction on error
        try {
          await this.databaseService.rollbackTransaction();
          this.logger.log('Transaction rolled back successfully');
        } catch (rollbackError) {
          this.logger.error('Error rolling back transaction:', rollbackError);
        }
        throw error;
      }
    } catch (error) {
      this.logger.error('Error creating withdrawal:', error);
      this.logger.error('Error details:', {
        message: error.message,
        stack: error.stack,
        name: error.name,
        code: error.code,
      });
      throw error;
    }
  }

  /**
   * Get all withdrawals for a business
   */
  async getBusinessWithdrawals(businessId: string) {
    this.logger.log(`Getting withdrawals for business ${businessId}`);
    const withdrawals = await this.databaseService.query(
      'SELECT * FROM "Withdrawal" WHERE "businessId" = $1 ORDER BY "createdAt" DESC',
      [businessId],
    );

    this.logger.log(
      `Found ${withdrawals.length} withdrawals for business ${businessId}`,
    );
    return withdrawals;
  }

  /**
   * Get withdrawal by ID
   */
  async getWithdrawalById(withdrawalId: string) {
    this.logger.log(`Getting withdrawal by ID: ${withdrawalId}`);
    const withdrawals = await this.databaseService.query(
      'SELECT * FROM "Withdrawal" WHERE id = $1',
      [withdrawalId],
    );

    if (withdrawals.length === 0) {
      this.logger.warn(`Withdrawal with ID ${withdrawalId} not found`);
      throw new NotFoundException(
        `Withdrawal with ID ${withdrawalId} not found`,
      );
    }

    this.logger.log(`Withdrawal found: ${withdrawals[0].id}`);
    return withdrawals[0];
  }

  /**
   * Approve a withdrawal and deduct balance from business
   */
  async approveWithdrawal(withdrawalId: string) {
    this.logger.log(`Approving withdrawal ${withdrawalId}`);

    // Get withdrawal details
    const withdrawal = await this.getWithdrawalById(withdrawalId);

    if (withdrawal.status !== 'pending') {
      this.logger.warn(
        `Withdrawal is not in pending status. Current status: ${withdrawal.status}`,
      );
      throw new Error('Withdrawal is not in pending status');
    }

    // Start transaction
    this.logger.log('Starting database transaction for approval');
    await this.databaseService.beginTransaction();

    try {
      this.logger.log('Updating withdrawal status to approved');
      // Update withdrawal status to approved
      const updatedWithdrawal = await this.databaseService.query(
        `UPDATE "Withdrawal" 
         SET status = $1, "updatedAt" = NOW() 
         WHERE id = $2 
         RETURNING *`,
        ['approved', withdrawalId],
      );

      // Note: Funds were already reserved when withdrawal was created
      // No need to deduct from balance again

      // Commit transaction
      this.logger.log('Committing transaction for approval');
      await this.databaseService.commitTransaction();

      this.logger.log(`Withdrawal ${withdrawalId} approved successfully`);
      return updatedWithdrawal[0];
    } catch (error) {
      this.logger.error('Error approving withdrawal:', error);
      // Rollback transaction on error
      this.logger.log('Rolling back transaction for approval');
      await this.databaseService.rollbackTransaction();
      throw error;
    }
  }

  /**
   * Decline a withdrawal and return funds to business balance
   */
  async declineWithdrawal(withdrawalId: string) {
    this.logger.log(`Declining withdrawal ${withdrawalId}`);

    // Get withdrawal details
    const withdrawal = await this.getWithdrawalById(withdrawalId);

    if (withdrawal.status !== 'pending') {
      this.logger.warn(
        `Withdrawal is not in pending status. Current status: ${withdrawal.status}`,
      );
      throw new Error('Withdrawal is not in pending status');
    }

    // Start transaction
    this.logger.log('Starting database transaction for decline');
    await this.databaseService.beginTransaction();

    try {
      this.logger.log('Updating withdrawal status to declined');
      // Update withdrawal status to declined
      const updatedWithdrawal = await this.databaseService.query(
        `UPDATE "Withdrawal" 
         SET status = $1, "updatedAt" = NOW() 
         WHERE id = $2 
         RETURNING *`,
        ['declined', withdrawalId],
      );

      this.logger.log('Returning funds to business balance');
      // Return amount to business balance
      await this.databaseService.query(
        `UPDATE "Business" 
         SET balance = balance + $1 
         WHERE id = $2`,
        [withdrawal.amount, withdrawal.businessId],
      );

      // Commit transaction
      this.logger.log('Committing transaction for decline');
      await this.databaseService.commitTransaction();

      this.logger.log(`Withdrawal ${withdrawalId} declined successfully`);
      return updatedWithdrawal[0];
    } catch (error) {
      this.logger.error('Error declining withdrawal:', error);
      // Rollback transaction on error
      this.logger.log('Rolling back transaction for decline');
      await this.databaseService.rollbackTransaction();
      throw error;
    }
  }

  /**
   * Update withdrawal details (Admin)
   */
  async update(id: string, data: any) {
    this.logger.log(`Admin updating withdrawal ${id}`);

    const fields: string[] = [];
    const values: any[] = [];
    let index = 1;

    if (data.amount !== undefined) {
      fields.push(`amount = $${index++}`);
      values.push(data.amount);
    }

    if (data.businessId !== undefined) {
      fields.push(`"businessId" = $${index++}`);
      values.push(data.businessId);
    }

    if (data.status !== undefined) {
      fields.push(`status = $${index++}`);
      values.push(data.status);
    }

    if (data.accountName !== undefined) {
      fields.push(`"accountName" = $${index++}`);
      values.push(data.accountName);
    }

    if (data.accountNumber !== undefined) {
      fields.push(`"accountNumber" = $${index++}`);
      values.push(data.accountNumber);
    }

    if (data.bankName !== undefined) {
      fields.push(`"bankName" = $${index++}`);
      values.push(data.bankName);
    }

    if (fields.length === 0) {
      return this.getWithdrawalById(id);
    }

    values.push(id);
    const query = `UPDATE "Withdrawal" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${index} RETURNING *`;
    const result = await this.databaseService.query(query, values);

    if (result.length === 0) {
      throw new NotFoundException('Withdrawal not found');
    }

    return result[0];
  }
}

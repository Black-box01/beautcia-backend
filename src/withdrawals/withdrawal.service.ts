import {
  Injectable,
  BadRequestException,
  NotFoundException,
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
      `SELECT w.*, b.name as "businessName", b.balance as "businessBalance",
              b."feeDebtBalance", GREATEST(b.balance - b."feeDebtBalance", 0) as "availableWithdrawalBalance",
              b.email as "businessEmail", b.id as "businessId"
       FROM "Withdrawal" w
       JOIN "Business" b ON w."businessId" = b.id
       ORDER BY w."createdAt" DESC`,
    );

    return withdrawals.map((w) => ({
      ...w,
      business: {
        name: w.businessName,
        balance: w.businessBalance ?? 0,
        feeDebtBalance: Number(w.feeDebtBalance || 0),
        availableWithdrawalBalance: Number(w.availableWithdrawalBalance || 0),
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
    const amount = Math.round(Number(withdrawalData.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException(
        'Withdrawal amount must be greater than zero',
      );
    }
    if (Math.abs(amount - Number(withdrawalData.amount)) > 0.000001) {
      throw new BadRequestException(
        'Withdrawal amount can have at most two decimal places',
      );
    }

    try {
      const rows = await this.databaseService.query(
        `WITH reserved AS (
           UPDATE "Business"
           SET balance = balance - $2, "updatedAt" = NOW()
           WHERE id = $1 AND $2 > 0
             AND balance - "feeDebtBalance" >= $2
           RETURNING *
         ), inserted AS (
           INSERT INTO "Withdrawal"
             ("businessId", amount, "accountName", "accountNumber", "bankName", status, "createdAt", "updatedAt")
           SELECT $1, $2, $3, $4, $5, 'pending', NOW(), NOW()
           FROM reserved
           RETURNING *
         )
         SELECT to_jsonb(w) || jsonb_build_object(
           'availableWithdrawalBalance', GREATEST(b.balance - b."feeDebtBalance", 0),
           'feeDebtBalance', b."feeDebtBalance"
         ) AS withdrawal
         FROM inserted w JOIN reserved b ON b.id = w."businessId"`,
        [
          businessId,
          amount,
          withdrawalData.accountName,
          withdrawalData.accountNumber,
          withdrawalData.bankName,
        ],
      );
      if (rows.length === 0) {
        const business = await this.databaseService.query(
          'SELECT id, balance, "feeDebtBalance" FROM "Business" WHERE id = $1',
          [businessId],
        );
        if (business.length === 0) {
          throw new NotFoundException(
            `Business with ID ${businessId} not found`,
          );
        }
        throw new BadRequestException(
          'Insufficient debt-adjusted balance for withdrawal',
        );
      }
      this.logger.log(
        `Withdrawal created successfully for business ${businessId}`,
      );
      return rows[0].withdrawal;
    } catch (error) {
      this.logger.error('Error creating withdrawal:', error);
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
   * Approve a withdrawal whose funds were reserved at creation.
   */
  async approveWithdrawal(withdrawalId: string) {
    this.logger.log(`Approving withdrawal ${withdrawalId}`);
    const rows = await this.databaseService.query(
      `UPDATE "Withdrawal"
       SET status = 'approved', "updatedAt" = NOW()
       WHERE id = $1 AND status = 'pending'
       RETURNING *`,
      [withdrawalId],
    );

    if (rows.length === 0) {
      const withdrawal = await this.getWithdrawalById(withdrawalId);
      throw new Error(
        `Withdrawal is not in pending status. Current status: ${withdrawal.status}`,
      );
    }

    this.logger.log(`Withdrawal ${withdrawalId} approved successfully`);
    return rows[0];
  }

  /**
   * Decline a withdrawal and release its reservation exactly once.
   */
  async declineWithdrawal(withdrawalId: string) {
    this.logger.log(`Declining withdrawal ${withdrawalId}`);
    const rows = await this.databaseService.query(
      `WITH claimed AS (
         UPDATE "Withdrawal"
         SET status = 'declined', "updatedAt" = NOW()
         WHERE id = $1 AND status = 'pending'
         RETURNING *
       ), released AS (
         UPDATE "Business" b
         SET balance = b.balance + w.amount, "updatedAt" = NOW()
         FROM claimed w
         WHERE b.id = w."businessId"
         RETURNING b.*
       )
       SELECT to_jsonb(w) || jsonb_build_object(
         'availableWithdrawalBalance', GREATEST(b.balance - b."feeDebtBalance", 0),
         'feeDebtBalance', b."feeDebtBalance"
       ) AS withdrawal
       FROM claimed w JOIN released b ON b.id = w."businessId"`,
      [withdrawalId],
    );

    if (rows.length === 0) {
      const withdrawal = await this.getWithdrawalById(withdrawalId);
      throw new Error(
        `Withdrawal is not in pending status. Current status: ${withdrawal.status}`,
      );
    }

    this.logger.log(`Withdrawal ${withdrawalId} declined successfully`);
    return rows[0].withdrawal;
  }

  /**
   * Update withdrawal details (Admin)
   */
  async update(id: string, data: any) {
    this.logger.log(`Admin updating withdrawal ${id}`);

    const fields: string[] = [];
    const values: any[] = [];
    let index = 1;

    if (
      data.amount !== undefined ||
      data.businessId !== undefined ||
      data.status !== undefined
    ) {
      throw new BadRequestException(
        'Withdrawal amount, business, and status must use the dedicated request and review actions',
      );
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

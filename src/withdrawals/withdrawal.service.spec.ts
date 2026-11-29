import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WithdrawalService } from './withdrawal.service';

const withdrawalData = {
  amount: 375,
  accountName: 'Business Owner',
  accountNumber: '0123456789',
  bankName: 'Test Bank',
};

describe('WithdrawalService', () => {
  let service: WithdrawalService;
  let databaseService: { query: jest.Mock };

  beforeEach(() => {
    databaseService = { query: jest.fn() };
    service = new WithdrawalService(databaseService as any);
    const logger = (service as any).logger;
    jest.spyOn(logger, 'log').mockImplementation(() => undefined);
    jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 10.001])(
    'rejects an invalid withdrawal amount before database access: %s',
    async (amount) => {
      await expect(
        service.createWithdrawal('business_1', { ...withdrawalData, amount }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(databaseService.query).not.toHaveBeenCalled();
    },
  );

  it('reserves funds atomically using the debt-adjusted available balance', async () => {
    const withdrawal = {
      id: 'withdrawal_1',
      businessId: 'business_1',
      amount: 375,
      status: 'pending',
      feeDebtBalance: 125,
      availableWithdrawalBalance: 0,
    };
    databaseService.query.mockResolvedValue([{ withdrawal }]);

    const result = await service.createWithdrawal('business_1', withdrawalData);

    expect(result).toBe(withdrawal);
    const reservation = databaseService.query.mock.calls[0];
    expect(reservation[0]).toContain('WITH reserved AS');
    expect(reservation[0]).toContain('SET balance = balance - $2');
    expect(reservation[0]).toContain('balance - "feeDebtBalance" >= $2');
    expect(reservation[0]).toContain(
      'GREATEST(b.balance - b."feeDebtBalance", 0)',
    );
    expect(reservation[1]).toEqual([
      'business_1',
      375,
      withdrawalData.accountName,
      withdrawalData.accountNumber,
      withdrawalData.bankName,
    ]);
  });

  it('rejects a withdrawal that exceeds the debt-adjusted balance', async () => {
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('WITH reserved AS')) return [];
      if (sql.includes('SELECT id, balance, "feeDebtBalance"')) {
        return [
          { id: 'business_1', balance: '500.00', feeDebtBalance: '125.00' },
        ];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(
      service.createWithdrawal('business_1', {
        ...withdrawalData,
        amount: 400,
      }),
    ).rejects.toThrow('Insufficient debt-adjusted balance');
  });

  it('reports a missing business when no reservation can be made', async () => {
    databaseService.query.mockResolvedValue([]);

    await expect(
      service.createWithdrawal('missing', withdrawalData),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('releases a declined withdrawal reservation exactly once', async () => {
    const withdrawal = {
      id: 'withdrawal_1',
      status: 'declined',
      feeDebtBalance: 125,
      availableWithdrawalBalance: 375,
    };
    databaseService.query.mockResolvedValue([{ withdrawal }]);

    const result = await service.declineWithdrawal('withdrawal_1');

    expect(result).toBe(withdrawal);
    const release = databaseService.query.mock.calls[0];
    expect(release[0]).toContain("SET status = 'declined'");
    expect(release[0]).toContain("WHERE id = $1 AND status = 'pending'");
    expect(release[0]).toContain('SET balance = b.balance + w.amount');
    expect(release[1]).toEqual(['withdrawal_1']);
  });

  it('does not release a declined withdrawal twice', async () => {
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('WITH claimed AS')) return [];
      if (sql.includes('SELECT * FROM "Withdrawal"')) {
        return [{ id: 'withdrawal_1', status: 'declined' }];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(service.declineWithdrawal('withdrawal_1')).rejects.toThrow(
      'not in pending status',
    );
    expect(
      databaseService.query.mock.calls.filter(([sql]) =>
        sql.includes('WITH claimed AS'),
      ),
    ).toHaveLength(1);
  });

  it('prevents generic updates from changing reserved amount, business, or status', async () => {
    await expect(
      service.update('withdrawal_1', { amount: 100, bankName: 'Test Bank' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(databaseService.query).not.toHaveBeenCalled();
  });
});

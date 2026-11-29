import { SchedulerService } from './scheduler.service';

function legacyBooking(overrides: Record<string, unknown> = {}) {
  return {
    id: 'booking_1',
    clientId: 'client_1',
    businessId: 'business_1',
    status: 'cancelled',
    paymentChannel: 'legacy',
    paymentStatus: 'held_in_escrow',
    refundProcessed: false,
    settledAt: null,
    servicePrice: '1000.00',
    platformFeeRate: '10.00',
    date: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
    serviceName: 'Service',
    clientName: 'Client',
    clientEmail: 'client@example.com',
    pushToken: 'push-token',
    ...overrides,
  };
}

describe('SchedulerService legacy refunds', () => {
  let service: SchedulerService;
  let databaseService: { query: jest.Mock };
  let emailService: { sendEmail: jest.Mock };
  let notificationService: { sendPushNotificationByToken: jest.Mock };
  let platformSettingsService: { getCompanyProfitPercentage: jest.Mock };
  let bookingCheckoutService: { expireDueCheckouts: jest.Mock };
  let bookingSettlementService: { settleFullPayment: jest.Mock };
  let bookingRefundService: { cancelGatewayBooking: jest.Mock };

  beforeEach(() => {
    databaseService = { query: jest.fn() };
    emailService = { sendEmail: jest.fn().mockResolvedValue(undefined) };
    notificationService = {
      sendPushNotificationByToken: jest.fn().mockResolvedValue(undefined),
    };
    platformSettingsService = {
      getCompanyProfitPercentage: jest.fn().mockResolvedValue(10),
    };
    bookingCheckoutService = {
      expireDueCheckouts: jest.fn().mockResolvedValue(0),
    };
    bookingSettlementService = { settleFullPayment: jest.fn() };
    bookingRefundService = { cancelGatewayBooking: jest.fn() };

    service = new SchedulerService(
      databaseService as any,
      emailService as any,
      notificationService as any,
      platformSettingsService as any,
      bookingCheckoutService as any,
      bookingSettlementService as any,
      bookingRefundService as any,
    );
    (service as any).logger = {
      debug: jest.fn(),
      log: jest.fn(),
      error: jest.fn(),
    };
  });

  it.each([
    ['cancelled', 900, 100, false],
    ['rejected', 1000, 0, true],
  ])(
    'claims, credits and records a %s legacy refund in one statement',
    async (status, refundAmount, cancellationFee, isRejected) => {
      const booking = legacyBooking({ status });
      databaseService.query.mockImplementation(async (sql: string) => {
        if (sql.includes("WHERE b.status IN ('cancelled', 'rejected')"))
          return [booking];
        if (sql.includes('WITH claimed AS')) return [{ id: booking.id }];
        throw new Error(`Unexpected query: ${sql}`);
      });

      await service.handleCancellationRefunds();

      const mutation = databaseService.query.mock.calls.find(([sql]) =>
        sql.includes('WITH claimed AS'),
      );
      expect(mutation?.[0]).toContain('UPDATE "Booking" b');
      expect(mutation?.[0]).toContain('UPDATE "User" u');
      expect(mutation?.[0]).toContain('INSERT INTO "Transaction"');
      expect(mutation?.[0]).toContain('b."refundProcessed" IS NOT TRUE');
      expect(mutation?.[0]).toContain('b."settledAt" IS NULL');
      expect(mutation?.[0]).toContain(
        'WHERE u.id = c."clientId" AND $2::real > 0',
      );
      expect(mutation?.[0]).toContain(
        'FROM claimed c\n               WHERE $2::real > 0',
      );
      expect(mutation?.[1]).toEqual([
        booking.id,
        refundAmount,
        cancellationFee,
        isRejected,
        10,
      ]);
      expect(
        databaseService.query.mock.calls.some(([sql]) =>
          sql.startsWith('UPDATE "User"'),
        ),
      ).toBe(false);
      expect(emailService.sendEmail).toHaveBeenCalledTimes(1);
      expect((service as any).logger.error).not.toHaveBeenCalled();
    },
  );

  it('does not notify when another scheduler already claimed the legacy refund', async () => {
    const booking = legacyBooking();
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes("WHERE b.status IN ('cancelled', 'rejected')"))
        return [booking];
      if (sql.includes('WITH claimed AS')) return [];
      throw new Error(`Unexpected query: ${sql}`);
    });

    await service.handleCancellationRefunds();

    expect(emailService.sendEmail).not.toHaveBeenCalled();
    expect(
      notificationService.sendPushNotificationByToken,
    ).not.toHaveBeenCalled();
  });

  it('expires and refunds a legacy pending booking atomically', async () => {
    const booking = legacyBooking({
      status: 'pending',
      businessName: 'Business',
      businessEmail: 'business@example.com',
      businessOwnerId: 'owner_1',
    });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes("WHERE b.status = 'pending'")) return [booking];
      if (sql.includes('WITH claimed AS')) {
        return [{ id: booking.id, refundAmount: 1000 }];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    await service.handleExpiredPendingAppointments();

    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(mutation?.[0]).toContain("SET status = 'expired'");
    expect(mutation?.[0]).toContain('UPDATE "User" u');
    expect(mutation?.[0]).toContain('INSERT INTO "DeclinedAppointment"');
    expect(mutation?.[0]).toContain('INSERT INTO "Transaction"');
    expect(mutation?.[0]).toContain(
      "b.\"paymentStatus\" IN ('paid', 'held_in_escrow')",
    );
    expect(mutation?.[1]).toEqual([
      booking.id,
      'Auto-cancelled: Vendor did not accept before appointment time',
      1000,
    ]);
    expect(
      databaseService.query.mock.calls.some(
        ([sql]) =>
          sql.startsWith('UPDATE "User"') || sql.startsWith('UPDATE "Booking"'),
      ),
    ).toBe(false);
    expect(emailService.sendEmail).toHaveBeenCalledTimes(2);
    expect((service as any).logger.error).not.toHaveBeenCalled();
  });

  it('does not mint a refund for an unpaid expired legacy booking', async () => {
    const booking = legacyBooking({
      status: 'pending',
      paymentStatus: 'pending',
      businessEmail: null,
    });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes("WHERE b.status = 'pending'")) return [booking];
      if (sql.includes('WITH claimed AS'))
        return [{ id: booking.id, refundAmount: 0 }];
      throw new Error(`Unexpected query: ${sql}`);
    });

    await service.handleExpiredPendingAppointments();

    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(mutation?.[0]).toContain(
      'WHERE u.id = c."clientId" AND c."refundAmount" > 0',
    );
    expect(mutation?.[0]).toContain(
      'FROM claimed c\n               WHERE c."refundAmount" > 0',
    );
    expect(emailService.sendEmail).toHaveBeenCalledTimes(1);
  });
});

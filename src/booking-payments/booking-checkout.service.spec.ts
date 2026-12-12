import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { BookingCheckoutService } from './booking-checkout.service';
import { CreateCheckoutDto } from './dto/create-checkout.dto';

const validTransaction = {
  transactionId: '123',
  reference: 'beautcia_ref',
  amount: 250,
  currency: 'NGN',
  status: 'successful',
};

function awaitingCheckout(overrides: Record<string, unknown> = {}) {
  return {
    id: 'checkout_1',
    clientId: 'client_1',
    status: 'awaiting_payment',
    planPercentage: 25,
    paymentMethod: 'flutterwave',
    currency: 'NGN',
    totalAmount: '1000.00',
    upfrontAmount: '250.00',
    gatewayReference: 'beautcia_ref',
    gatewayTransactionId: null as string | null,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    bookings: [],
    ...overrides,
  };
}

describe('BookingCheckoutService', () => {
  let service: BookingCheckoutService;
  let databaseService: { query: jest.Mock };
  let flutterwaveService: {
    verifyTransaction: jest.Mock;
    isValidWebhookHash: jest.Mock;
  };
  let notificationsService: {
    sendPushNotificationToUser: jest.Mock;
  };
  let platformSettingsService: { getCompanyProfitPercentage: jest.Mock };

  beforeEach(() => {
    databaseService = { query: jest.fn() };
    flutterwaveService = {
      verifyTransaction: jest.fn().mockResolvedValue(validTransaction),
      isValidWebhookHash: jest.fn().mockReturnValue(true),
    };
    notificationsService = {
      sendPushNotificationToUser: jest.fn().mockResolvedValue(undefined),
    };
    platformSettingsService = {
      getCompanyProfitPercentage: jest.fn().mockResolvedValue(10),
    };
    service = new BookingCheckoutService(
      databaseService as any,
      platformSettingsService as any,
      flutterwaveService as any,
      notificationsService as any,
    );
  });

  function mockVerificationQueries(checkout = awaitingCheckout()) {
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id')) {
        return [checkout];
      }
      if (sql.includes('WHERE "gatewayTransactionId" = $1 AND id <> $2')) {
        return [];
      }
      if (sql.includes('WITH eligible AS')) {
        return [
          {
            ...checkout,
            status: 'paid',
            gatewayTransactionId: validTransaction.transactionId,
            verifiedAt: new Date().toISOString(),
          },
        ];
      }
      if (sql.includes('SELECT c.*')) {
        return [checkout];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });
  }

  it('verifies the provider transaction before marking a checkout paid', async () => {
    mockVerificationQueries();

    const result = await service.verifyCheckout('checkout_1', '123', {
      userId: 'client_1',
    });

    expect(result.status).toBe('paid');
    expect(flutterwaveService.verifyTransaction).toHaveBeenCalledWith('123');
    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH eligible AS'),
    );
    expect(mutation?.[0]).toContain(
      'WHERE other."gatewayTransactionId" = $2 AND other.id <> c.id',
    );
    expect(mutation?.[0]).toContain("'gateway_payment'");
    expect(mutation?.[0]).toContain('pg_advisory_xact_lock');
    expect(mutation?.[0]).toContain(
      "other.status NOT IN ('cancelled', 'rejected', 'expired')",
    );
    expect(mutation?.[0]).toContain('FOR UPDATE OF r');
    expect(mutation?.[0]).toContain("recurring.status <> 'pending'");
    expect(mutation?.[0]).toContain('AND c."expiresAt" > NOW()');
    expect(mutation?.[0]).not.toContain('GROUP BY c.id');
    expect(mutation?.[0]).toContain('FROM paid b');
    expect(mutation?.[0]).toContain('WHERE b."checkoutId" = c.id');
    expect(mutation?.[0]).toContain('CROSS JOIN recurring_locks locked');
    expect(mutation?.[0]).not.toContain('JOIN recurring_locks locked ON');
  });

  it.each([
    [{ status: 'failed' }, 'not successful'],
    [{ currency: 'USD' }, 'currency must be NGN'],
    [{ amount: 249.99 }, 'amount does not match'],
    [{ reference: 'other_reference' }, 'reference does not match'],
    [{ transactionId: '999' }, 'ID does not match'],
  ])('rejects an invalid provider response: %s', async (override, message) => {
    mockVerificationQueries();
    flutterwaveService.verifyTransaction.mockResolvedValue({
      ...validTransaction,
      ...override,
    });

    await expect(
      service.verifyCheckout('checkout_1', '123', { userId: 'client_1' }),
    ).rejects.toThrow(message);
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('WITH eligible AS'),
      ),
    ).toBe(false);
  });

  it('pays a checkout from the wallet and records a wallet audit entry', async () => {
    const checkout = awaitingCheckout();
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('WITH checkout_lock AS')) {
        return [
          {
            ...checkout,
            status: 'paid',
            paymentMethod: 'wallet',
            verifiedAt: new Date().toISOString(),
            bookings: [],
          },
        ];
      }
      if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id')) {
        return [checkout];
      }
      if (sql.includes('SELECT balance FROM "User" WHERE id')) {
        return [{ balance: 500 }];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.payCheckoutWithWallet('checkout_1', {
      userId: 'client_1',
    });

    expect(result.status).toBe('paid');
    expect(result.paymentMethod).toBe('wallet');
    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH checkout_lock AS'),
    );
    expect(mutation?.[0]).toContain('UPDATE "User"');
    expect(mutation?.[0]).toContain('"paymentChannel" = \'wallet\'');
    expect(mutation?.[0]).toContain("'wallet_payment'");
    expect(mutation?.[0]).toContain("'booking_payment'");
    expect(mutation?.[0]).toContain(
      "jsonb_build_object('verifiedAt', NOW(), 'source', 'wallet')",
    );
    expect(
      notificationsService.sendPushNotificationToUser,
    ).toHaveBeenCalledWith(
      'client_1',
      'Payment confirmed',
      expect.stringContaining('250.00'),
    );
  });

  it('rejects wallet payment when the balance is insufficient without debiting', async () => {
    const checkout = awaitingCheckout();
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id')) {
        return [checkout];
      }
      if (sql.includes('SELECT balance FROM "User" WHERE id')) {
        return [{ balance: 100 }];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(
      service.payCheckoutWithWallet('checkout_1', { userId: 'client_1' }),
    ).rejects.toThrow('Insufficient wallet balance');
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('WITH checkout_lock AS'),
      ),
    ).toBe(false);
  });

  it('treats a wallet-paid checkout as an idempotent replay', async () => {
    const checkout = awaitingCheckout({
      status: 'paid',
      paymentMethod: 'wallet',
    });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id')) {
        return [checkout];
      }
      if (sql.includes('SELECT c.*')) {
        return [checkout];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.payCheckoutWithWallet('checkout_1', {
      userId: 'client_1',
    });

    expect(result.status).toBe('paid');
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('WITH checkout_lock AS'),
      ),
    ).toBe(false);
  });

  it('rejects wallet payment for a checkout paid with another method', async () => {
    databaseService.query.mockResolvedValue([
      awaitingCheckout({
        status: 'paid',
        paymentMethod: 'flutterwave',
        gatewayTransactionId: '123',
      }),
    ]);

    await expect(
      service.payCheckoutWithWallet('checkout_1', { userId: 'client_1' }),
    ).rejects.toThrow('already paid with another payment method');
  });

  it('rejects verification by a non-owner', async () => {
    mockVerificationQueries();

    await expect(
      service.verifyCheckout('checkout_1', '123', { userId: 'client_2' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(flutterwaveService.verifyTransaction).not.toHaveBeenCalled();
  });

  it('rejects a transaction already linked to another checkout', async () => {
    mockVerificationQueries();
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id')) {
        return [awaitingCheckout()];
      }
      if (sql.includes('WHERE "gatewayTransactionId" = $1 AND id <> $2')) {
        return [{ id: 'checkout_other' }];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(
      service.verifyCheckout('checkout_1', '123', { userId: 'client_1' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(flutterwaveService.verifyTransaction).not.toHaveBeenCalled();
  });

  it.each(['partially_refunded', 'refunded', 'failed'])(
    'treats a duplicate callback for a %s checkout as an idempotent replay',
    async (status) => {
      const checkout = awaitingCheckout({
        status,
        gatewayTransactionId: '123',
      });
      databaseService.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id')) {
          return [checkout];
        }
        if (sql.includes('SELECT c.*')) {
          return [checkout];
        }
        throw new Error(`Unexpected query: ${sql}`);
      });

      const result = await service.verifyCheckout('checkout_1', '123', {
        userId: 'client_1',
      });

      expect(result.status).toBe(status);
      expect(flutterwaveService.verifyTransaction).not.toHaveBeenCalled();
      expect(
        databaseService.query.mock.calls.some(([sql]) =>
          sql.includes('WITH eligible AS'),
        ),
      ).toBe(false);
    },
  );

  it('rejects a replay with a different transaction ID', async () => {
    databaseService.query.mockResolvedValue([
      awaitingCheckout({ status: 'paid', gatewayTransactionId: '123' }),
    ]);

    await expect(
      service.verifyCheckout('checkout_1', '999', { userId: 'client_1' }),
    ).rejects.toThrow('paid with another transaction');
  });

  it('converges SDK and webhook verification without duplicate payment writes', async () => {
    let checkout = awaitingCheckout();
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id')) {
        return [checkout];
      }
      if (sql.includes('WHERE "gatewayTransactionId" = $1 AND id <> $2')) {
        return [];
      }
      if (sql.includes('WHERE "gatewayReference" = $1')) {
        return [{ id: checkout.id }];
      }
      if (sql.includes('WITH eligible AS')) {
        checkout = {
          ...checkout,
          status: 'paid',
          gatewayTransactionId: '123',
        };
        return [checkout];
      }
      if (sql.includes('SELECT c.*')) {
        return [checkout];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    await service.verifyCheckout('checkout_1', '123', { userId: 'client_1' });
    const webhookResult = await service.verifyWebhook('valid-hash', {
      data: { id: '123', tx_ref: 'beautcia_ref' },
    });

    expect(webhookResult.status).toBe('paid');
    expect(flutterwaveService.verifyTransaction).toHaveBeenCalledTimes(1);
    expect(
      databaseService.query.mock.calls.filter(([sql]) =>
        sql.includes('WITH eligible AS'),
      ),
    ).toHaveLength(1);
  });

  it('creates full refund obligations when availability changes after provider success', async () => {
    const checkout = awaitingCheckout();
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id'))
        return [checkout];
      if (sql.includes('WHERE "gatewayTransactionId" = $1 AND id <> $2'))
        return [];
      if (sql.includes('WITH eligible AS')) return [];
      if (sql.includes('WITH claimed AS')) {
        return [
          {
            ...checkout,
            status: 'failed',
            gatewayTransactionId: '123',
            bookings: [],
          },
        ];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.verifyCheckout('checkout_1', '123', {
      userId: 'client_1',
    });

    expect(result.status).toBe('failed');
    expect(flutterwaveService.verifyTransaction).toHaveBeenCalledWith('123');
    const fallback = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(fallback?.[0]).toContain("'gateway_payment'");
    expect(fallback?.[0]).toContain("'gateway_refund'");
    expect(fallback?.[0]).toContain(
      "'gateway-refund:' || b.\"checkoutId\" || ':' || b.id || ':unavailable'",
    );
    expect(fallback?.[0]).toContain(
      'WHERE other."gatewayTransactionId" = $2 AND other.id <> c.id',
    );
    expect(fallback?.[0]).toContain("'availability_conflict'");
    expect(fallback?.[0]).toContain('"recurringRequestId" = NULL');
    expect(fallback?.[0]).toContain(
      '"totalRecordedPayment" = b."upfrontAmount"',
    );
    expect(fallback?.[0]).toContain('WHEN b."upfrontAmount" > 0');
    expect(fallback?.[0]).not.toContain('GROUP BY c.id');
    expect(fallback?.[0]).toContain('FROM cancelled b');
    expect(fallback?.[0]).toContain('WHERE b."checkoutId" = c.id');
  });

  it('does not issue a fallback refund when another checkout claims the transaction during verification', async () => {
    const checkout = awaitingCheckout();
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id'))
        return [checkout];
      if (sql.includes('WHERE "gatewayTransactionId" = $1 AND id <> $2'))
        return [];
      if (sql.includes('WITH eligible AS')) return [];
      if (sql.includes('WITH claimed AS')) return [];
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(
      service.verifyCheckout('checkout_1', '123', { userId: 'client_1' }),
    ).rejects.toThrow('Checkout payment state changed during verification');

    const fallback = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(fallback?.[0]).toContain('AND c."gatewayTransactionId" IS NULL');
    expect(fallback?.[0]).toContain(
      'WHERE other."gatewayTransactionId" = $2 AND other.id <> c.id',
    );
  });

  it('refunds a successful provider payment that arrives after checkout expiry', async () => {
    const checkout = awaitingCheckout({
      expiresAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id'))
        return [checkout];
      if (sql.includes('WHERE "gatewayTransactionId" = $1 AND id <> $2'))
        return [];
      if (sql.includes('WITH eligible AS')) return [];
      if (sql.includes('WITH claimed AS')) {
        return [
          {
            ...checkout,
            status: 'failed',
            gatewayTransactionId: '123',
            bookings: [],
          },
        ];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.verifyCheckout('checkout_1', '123', {
      userId: 'client_1',
    });

    expect(result.status).toBe('failed');
    expect(flutterwaveService.verifyTransaction).toHaveBeenCalledWith('123');
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes("SET status = 'expired'"),
      ),
    ).toBe(false);
  });

  it('audits and refunds a successful payment for an already expired checkout', async () => {
    const checkout = awaitingCheckout({
      status: 'expired',
      expiresAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM "BookingCheckout" WHERE id'))
        return [checkout];
      if (sql.includes('WHERE "gatewayTransactionId" = $1 AND id <> $2'))
        return [];
      if (sql.includes('WITH eligible AS')) return [];
      if (sql.includes('WITH claimed AS')) {
        return [
          {
            ...checkout,
            status: 'failed',
            gatewayTransactionId: '123',
            bookings: [],
          },
        ];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.verifyCheckout('checkout_1', '123', {
      userId: 'client_1',
    });

    expect(result.status).toBe('failed');
    expect(flutterwaveService.verifyTransaction).toHaveBeenCalledWith('123');
    const fallback = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(fallback?.[0]).toContain(
      "c.status IN ('awaiting_payment', 'expired')",
    );
    expect(fallback?.[0]).toContain("'gateway_payment'");
    expect(fallback?.[0]).toContain("'gateway_refund'");
    expect(fallback?.[0]).toContain('"recurringRequestId" = NULL');
  });

  it('releases recurring request ownership when an unpaid checkout expires', async () => {
    databaseService.query.mockResolvedValue([{ id: 'checkout_1' }]);

    await service.expireCheckout('checkout_1');

    const mutation = databaseService.query.mock.calls[0];
    expect(mutation[0]).toContain(
      'SET status = \'cancelled\', "recurringRequestId" = NULL',
    );
    expect(mutation[0]).toContain(`AND "paymentStatus" = 'awaiting_payment'`);
  });

  it('rejects an invalid webhook signature before reading the database', async () => {
    flutterwaveService.isValidWebhookHash.mockReturnValue(false);

    await expect(
      service.verifyWebhook('invalid', { data: { id: '123', tx_ref: 'ref' } }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(databaseService.query).not.toHaveBeenCalled();
  });

  it('replays checkout creation for the same client idempotency key and request', async () => {
    const dto: CreateCheckoutDto = {
      planPercentage: 25,
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      bookingIds: ['booking_1'],
    };
    const requestHash = (service as any).hashRequest(dto);
    const existing = awaitingCheckout({ requestHash });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('"clientId" = $1 AND "idempotencyKey" = $2')) {
        return [existing];
      }
      if (sql.includes('SELECT c.*')) {
        return [existing];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.createCheckout('client_1', dto);

    expect(result.id).toBe('checkout_1');
    expect(result.upfrontAmount).toBe(250);
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO "BookingCheckout"'),
      ),
    ).toBe(false);
  });

  it('rejects reuse of an idempotency key for a different request', async () => {
    const dto: CreateCheckoutDto = {
      planPercentage: 25,
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      bookingIds: ['booking_1'],
    };
    databaseService.query.mockResolvedValue([
      awaitingCheckout({ requestHash: 'different-request' }),
    ]);

    await expect(service.createCheckout('client_1', dto)).rejects.toThrow(
      'different checkout',
    );
  });

  it('serializes new-booking availability and counts unpaid checkout holds', async () => {
    const dto: CreateCheckoutDto = {
      planPercentage: 25,
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      items: [{ serviceId: 'service_1', date: '2030-01-01T10:00:00.000Z' }],
    };
    const checkout = awaitingCheckout({ bookings: [] });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('"clientId" = $1 AND "idempotencyKey" = $2')) return [];
      if (sql.includes('FROM "User" WHERE id')) {
        return [
          { id: 'client_1', name: 'Client', email: 'client@example.com' },
        ];
      }
      if (
        sql.includes('SELECT id FROM "BookingCheckout"') &&
        sql.includes('"expiresAt" <= NOW()')
      ) {
        return [];
      }
      if (sql.includes('SELECT b.id, b."checkoutId"')) return [];
      if (sql.includes('SELECT s.* FROM "Service"')) {
        return [
          {
            id: 'service_1',
            businessId: 'business_1',
            price: '1000.00',
            homeServicePrice: null,
            onSitePrice: null,
            duration: 60,
          },
        ];
      }
      if (sql.includes('WITH prepared AS')) return [checkout];
      if (sql.includes('FROM jsonb_to_recordset')) return [];
      throw new Error(`Unexpected query: ${sql}`);
    });

    await service.createCheckout('client_1', dto);

    const precheck = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('SELECT v.id'),
    );
    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH prepared AS'),
    );
    expect(precheck?.[0]).toContain(
      "b.status NOT IN ('cancelled', 'rejected', 'expired')",
    );
    expect(precheck?.[0]).not.toContain("b.status <> 'awaiting_payment'");
    expect(precheck?.[0]).toContain('expired_hold."expiresAt" <= NOW()');
    expect(mutation?.[0]).toContain('pg_advisory_xact_lock');
    expect(mutation?.[0]).toContain(
      "b.status NOT IN ('cancelled', 'rejected', 'expired')",
    );
    expect(mutation?.[0]).toContain('expired_hold."expiresAt" <= NOW()');
    expect(mutation?.[0]).toContain(
      'AND NOT EXISTS (SELECT 1 FROM prepared WHERE date <= NOW())',
    );
    expect(mutation?.[0]).not.toContain('GROUP BY c.id');
    expect(mutation?.[0]).toContain('FROM inserted b');
    expect(mutation?.[0]).toContain('WHERE b."checkoutId" = c.id');
  });

  it("releases the client's own unpaid hold for the same slot before checkout", async () => {
    const dto: CreateCheckoutDto = {
      planPercentage: 25,
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      items: [{ serviceId: 'service_1', date: '2030-01-01T10:00:00.000Z' }],
    };
    const checkout = awaitingCheckout({ bookings: [] });
    databaseService.query.mockImplementation(
      async (sql: string, params: any[]) => {
        if (sql.includes('"clientId" = $1 AND "idempotencyKey" = $2'))
          return [];
        if (sql.includes('FROM "User" WHERE id')) return [{ id: 'client_1' }];
        if (
          sql.includes('SELECT id FROM "BookingCheckout"') &&
          sql.includes('"expiresAt" <= NOW()')
        ) {
          return [];
        }
        if (sql.includes('SELECT s.* FROM "Service"')) {
          return [
            {
              id: 'service_1',
              businessId: 'business_1',
              price: '1000.00',
              duration: 60,
            },
          ];
        }
        if (sql.includes('SELECT b.id, b."checkoutId"')) {
          return [{ id: 'old_hold', checkoutId: 'old_checkout' }];
        }
        if (sql.includes('WITH expired_checkout AS')) return [];
        if (sql.includes('WITH prepared AS')) return [checkout];
        if (sql.includes('FROM jsonb_to_recordset')) return [];
        throw new Error(`Unexpected query: ${sql}`);
      },
    );

    await service.createCheckout('client_1', dto);

    const release = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('SELECT b.id, b."checkoutId"'),
    );
    expect(release).toBeTruthy();
    const cleanup = databaseService.query.mock.calls.find(
      ([sql, params]) =>
        sql.includes('WITH expired_checkout AS') &&
        params?.[0] === 'old_checkout',
    );
    expect(cleanup).toBeTruthy();
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('WITH prepared AS'),
      ),
    ).toBe(true);
  });

  it('rejects a new checkout when an unpaid hold already reserves the slot', async () => {
    const dto: CreateCheckoutDto = {
      planPercentage: 50,
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      items: [{ serviceId: 'service_1', date: '2030-01-01T10:00:00.000Z' }],
    };
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('"clientId" = $1 AND "idempotencyKey" = $2')) return [];
      if (sql.includes('FROM "User" WHERE id')) return [{ id: 'client_1' }];
      if (
        sql.includes('SELECT id FROM "BookingCheckout"') &&
        sql.includes('"expiresAt" <= NOW()')
      ) {
        return [];
      }
      if (sql.includes('SELECT b.id, b."checkoutId"')) return [];
      if (sql.includes('SELECT s.* FROM "Service"')) {
        return [
          {
            id: 'service_1',
            businessId: 'business_1',
            price: '1000.00',
            duration: 60,
          },
        ];
      }
      if (sql.includes('FROM jsonb_to_recordset'))
        return [{ id: 'existing_hold' }];
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(service.createCheckout('client_1', dto)).rejects.toThrow(
      'no longer available',
    );
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO "BookingCheckout"'),
      ),
    ).toBe(false);
  });

  it('stores the effective price when linking an existing unpaid booking', async () => {
    const dto: CreateCheckoutDto = {
      planPercentage: 25,
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      bookingIds: ['booking_1'],
    };
    const booking = {
      id: 'booking_1',
      clientId: 'client_1',
      serviceId: 'service_1',
      businessId: 'business_1',
      staffId: null,
      status: 'awaiting_payment',
      paymentStatus: 'awaiting_payment',
      checkoutId: null,
      date: '2030-01-01T10:00:00.000Z',
      notes: 'Location preference: home\nAddress: office park',
      servicePrice: '1000.00',
      serviceHomeServicePrice: '1200.00',
      serviceOnSitePrice: '1500.00',
      platformFeeRate: '10.00',
      serviceDuration: 60,
      isRecurring: false,
      recurrenceInterval: null,
      recurrenceEndDate: null,
      recurrencePattern: null,
      appointmentCode: '123456',
      recurringRequestId: null,
    };
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('"clientId" = $1 AND "idempotencyKey" = $2')) return [];
      if (sql.includes('FROM "User" WHERE id')) return [{ id: 'client_1' }];
      if (
        sql.includes('SELECT id FROM "BookingCheckout"') &&
        sql.includes('"expiresAt" <= NOW()')
      ) {
        return [];
      }
      if (sql.includes('SELECT b.*, COALESCE(s.duration')) return [booking];
      if (sql.includes('WITH eligible AS')) {
        return [
          awaitingCheckout({
            totalAmount: '1200.00',
            upfrontAmount: '300.00',
            bookings: [
              {
                ...booking,
                servicePrice: '1200.00',
                upfrontAmount: '300.00',
                outstandingAmount: '900.00',
              },
            ],
          }),
        ];
      }
      if (sql.includes('FROM jsonb_to_recordset')) return [];
      throw new Error(`Unexpected query: ${sql}`);
    });

    await service.createCheckout('client_1', dto);

    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH eligible AS'),
    );
    expect(mutation?.[0]).toContain('"servicePrice" = v."servicePrice"');
    expect(JSON.parse(mutation?.[1][11])).toEqual([
      {
        id: 'booking_1',
        servicePrice: 1200,
        upfrontAmount: 300,
        outstandingAmount: 900,
      },
    ]);
    expect(mutation?.[0]).not.toContain('GROUP BY c.id');
    expect(mutation?.[0]).toContain('FROM linked b');
    expect(mutation?.[0]).toContain('WHERE b."checkoutId" = c.id');
    expect(mutation?.[0]).toContain(
      'CROSS JOIN jsonb_to_recordset($12::jsonb)',
    );
    expect(mutation?.[0]).not.toContain(') ON v.id = b.id');
  });

  it('rejects a new recurring series when the service already has an active one', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        {
          id: 'service_1',
          businessId: 'business_1',
          name: 'Braiding',
          price: 1000,
          duration: 60,
        },
      ])
      .mockResolvedValueOnce([{ id: 'booking_root', serviceId: 'service_1' }]);

    await expect(
      (service as any).prepareNewBookings('client_1', { id: 'client_1' }, [
        {
          serviceId: 'service_1',
          date: '2030-01-31T10:00:00.000Z',
          isRecurring: true,
          recurrenceInterval: 'monthly',
        },
      ]),
    ).rejects.toBeInstanceOf(ConflictException);

    const duplicateCheck = databaseService.query.mock.calls[1][0];
    expect(duplicateCheck).toContain('"isRecurring" = TRUE');
    expect(duplicateCheck).toContain('"recurringRequestId" IS NULL');
    expect(duplicateCheck).toContain(
      "status IN ('awaiting_payment', 'pending', 'confirmed', 'completed', 'paid')",
    );
    expect(duplicateCheck).toContain('"recurrenceEndDate" > NOW()');
  });

  it('replaces an abandoned unpaid recurring series instead of failing the checkout', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        {
          id: 'service_1',
          businessId: 'business_1',
          name: 'Braiding',
          price: 1000,
          duration: 60,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'booking_old',
          serviceId: 'service_1',
          status: 'awaiting_payment',
          paymentStatus: 'awaiting_payment',
          checkoutId: 'checkout_old',
        },
      ])
      .mockResolvedValueOnce([]);

    const prepared = await (service as any).prepareNewBookings(
      'client_1',
      { id: 'client_1' },
      [
        {
          serviceId: 'service_1',
          date: '2030-01-31T10:00:00.000Z',
          isRecurring: true,
          recurrenceInterval: 'monthly',
        },
      ],
    );

    expect(prepared).toHaveLength(1);
    expect(prepared[0]).toMatchObject({
      serviceId: 'service_1',
      isRecurring: true,
    });
    const release = databaseService.query.mock.calls[2];
    expect(release[0]).toContain(`SET status = 'expired'`);
    expect(release[1]).toEqual(['checkout_old']);
  });

  it('prepares a recurring occurrence from snapshot price/duration and series metadata', async () => {
    databaseService.query.mockResolvedValue([
      {
        id: 'request_1',
        businessId: 'business_1',
        serviceId: 'service_1',
        clientId: 'client_1',
        status: 'pending',
        staffId: null,
        scheduledDate: '2030-01-31T10:00:00.000Z',
        servicePrice: '1250.50',
        serviceDuration: 75,
        serviceName: 'Braiding',
        serviceBusinessId: 'business_1',
        originalIsRecurring: true,
        originalRecurrenceInterval: 'custom',
        originalRecurrenceEndDate: '2031-01-31T10:00:00.000Z',
        originalRecurrencePattern: 'EVERY 3 WEEKS',
      },
    ]);

    const prepared = await (service as any).prepareRecurringBooking(
      'client_1',
      { id: 'client_1' },
      'request_1',
    );

    const select = databaseService.query.mock.calls[0][0];
    expect(select).toContain('r."servicePrice"');
    expect(select).toContain('r."serviceDuration"');
    expect(prepared).toHaveLength(1);
    expect(prepared[0]).toMatchObject({
      serviceId: 'service_1',
      servicePrice: 1250.5,
      durationMinutes: 75,
      isRecurring: true,
      recurrenceInterval: 'custom',
      recurrenceEndDate: '2031-01-31T10:00:00.000Z',
      recurrencePattern: 'every 3 weeks',
      recurringRequestId: 'request_1',
    });
  });

  it('reserves a pending recurring request while inserting its checkout', async () => {
    databaseService.query.mockResolvedValue([awaitingCheckout()]);

    await (service as any).insertCheckoutWithNewBookings(
      [
        'checkout_1',
        'client_1',
        100,
        1250.5,
        1250.5,
        'beautcia_ref',
        '11111111-1111-4111-8111-111111111111',
        'request_hash',
        new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      ],
      [
        {
          id: 'booking_1',
          date: '2030-01-31T10:00:00.000Z',
          clientId: 'client_1',
          serviceId: 'service_1',
          businessId: 'business_1',
          staffId: null,
          recurringRequestId: 'request_1',
        },
      ],
      100,
    );

    const mutation = databaseService.query.mock.calls[0][0];
    expect(mutation).toContain('), recurring_requests AS (');
    expect(mutation).toContain('FOR UPDATE OF r');
    expect(mutation).toContain("rr.status <> 'pending'");
    expect(mutation).toContain('rr."clientId" <> v."clientId"');
    expect(mutation).toContain('), recurring_scopes AS (');
    expect(mutation).toContain("'recurring-series:' ||");
    expect(mutation).toContain(
      '(SELECT COUNT(*) FROM recurring_locks) = (SELECT COUNT(*) FROM recurring_scopes)',
    );
    expect(mutation).toContain('series."recurringRequestId" IS NULL');
    expect(mutation).toContain(
      "series.status IN ('awaiting_payment', 'pending', 'confirmed', 'completed', 'paid')",
    );
  });

  it('requires exactly one checkout input mode', async () => {
    databaseService.query.mockResolvedValue([]);

    await expect(
      service.createCheckout('client_1', {
        planPercentage: 50,
        idempotencyKey: '11111111-1111-4111-8111-111111111111',
        items: [{ serviceId: 'service_1', date: '2030-01-01' }],
        bookingIds: ['booking_1'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

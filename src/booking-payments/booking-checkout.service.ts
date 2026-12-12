import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomInt, randomUUID } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import {
  getBookingServicePrice,
  roundMoney,
} from '../platform-settings/commission.util';
import {
  allocateUpfrontAmounts,
  normalizeInstallmentPlan,
} from './booking-payment.util';
import { CheckoutItemDto, CreateCheckoutDto } from './dto/create-checkout.dto';
import { FlutterwaveService } from './flutterwave.service';
import { normalizeRecurrence } from '../bookings/recurrence.util';

interface PreparedBooking {
  id: string;
  date: string;
  notes: string | null;
  clientId: string;
  serviceId: string;
  businessId: string;
  staffId: string | null;
  durationMinutes: number;
  isRecurring: boolean;
  recurrenceInterval: string | null;
  recurrenceEndDate: string | null;
  recurrencePattern: string | null;
  servicePrice: number;
  serviceHomeServicePrice: number | null;
  serviceOnSitePrice: number | null;
  platformFeeRate: number;
  appointmentCode: string;
  recurringRequestId: string | null;
  upfrontAmount: number;
  outstandingAmount: number;
}

interface CheckoutAccess {
  userId: string;
  role?: string;
}

@Injectable()
export class BookingCheckoutService {
  private readonly logger = new Logger(BookingCheckoutService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly platformSettingsService: PlatformSettingsService,
    private readonly flutterwaveService: FlutterwaveService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createCheckout(clientId: string, dto: CreateCheckoutDto): Promise<any> {
    const planPercentage = this.normalizePlan(dto.planPercentage);
    const paymentMethod = dto.paymentMethod ?? 'flutterwave';
    const requestHash = this.hashRequest(dto);
    const existing = await this.findByClientAndKey(
      clientId,
      dto.idempotencyKey,
    );

    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictException(
          'This idempotency key was already used for a different checkout',
        );
      }
      if (
        paymentMethod === 'wallet' &&
        existing.status === 'awaiting_payment'
      ) {
        return this.payCheckoutWithWallet(existing.id, { userId: clientId });
      }
      return this.getCheckoutById(existing.id, { userId: clientId });
    }

    const modeCount = [
      dto.items,
      dto.bookingIds,
      dto.recurringRequestId,
    ].filter((value) => value !== undefined).length;
    if (modeCount !== 1) {
      throw new BadRequestException(
        'Provide exactly one of items, bookingIds, or recurringRequestId',
      );
    }

    const clients = await this.databaseService.query(
      'SELECT id, name, email, "phoneNumber", address FROM "User" WHERE id = $1',
      [clientId],
    );
    if (clients.length === 0) {
      throw new NotFoundException('Client not found');
    }

    // Drop this client's overdue unpaid holds so an abandoned checkout never
    // makes their own appointment time look reserved.
    await this.expireClientDueCheckouts(clientId);

    let prepared: PreparedBooking[];
    let createNewBookings = false;
    if (dto.items) {
      if (dto.items.length > 50) {
        throw new BadRequestException(
          'A checkout can contain at most 50 services',
        );
      }
      prepared = await this.prepareNewBookings(clientId, clients[0], dto.items);
      createNewBookings = true;
    } else if (dto.recurringRequestId) {
      prepared = await this.prepareRecurringBooking(
        clientId,
        clients[0],
        dto.recurringRequestId,
      );
      createNewBookings = true;
    } else {
      prepared = await this.prepareExistingBookings(
        clientId,
        dto.bookingIds || [],
      );
    }

    if (prepared.length === 0) {
      throw new BadRequestException(
        'Checkout must contain at least one booking',
      );
    }

    // Creating new bookings must supersede this client's own unpaid hold for
    // the same slot (for example after they closed the payment sheet).
    if (createNewBookings) {
      await this.releaseClientUnpaidHolds(clientId, prepared);
    }
    await this.assertPreparedAvailability(prepared);

    const prices = prepared.map((booking) => booking.servicePrice);
    const allocations = allocateUpfrontAmounts(prices, planPercentage);
    prepared = prepared.map((booking, index) => ({
      ...booking,
      upfrontAmount: allocations[index],
      outstandingAmount: roundMoney(booking.servicePrice - allocations[index]),
    }));

    const totalAmount = roundMoney(
      prices.reduce((sum, price) => sum + roundMoney(price), 0),
    );
    const upfrontAmount = roundMoney(
      allocations.reduce((sum, amount) => sum + amount, 0),
    );
    if (totalAmount <= 0 || upfrontAmount <= 0) {
      throw new BadRequestException(
        'Checkout amount must be greater than zero',
      );
    }

    const checkoutId = `checkout_${randomUUID()}`;
    const gatewayReference = `beautcia_${randomUUID()}`;
    const expiryMinutes = this.getExpiryMinutes();
    const expiresAt = new Date(
      Date.now() + expiryMinutes * 60 * 1000,
    ).toISOString();
    const commonParams = [
      checkoutId,
      clientId,
      planPercentage,
      totalAmount,
      upfrontAmount,
      gatewayReference,
      dto.idempotencyKey,
      requestHash,
      expiresAt,
    ];

    try {
      const rows = createNewBookings
        ? await this.insertCheckoutWithNewBookings(
            commonParams,
            prepared,
            planPercentage,
            paymentMethod,
          )
        : await this.linkCheckoutToBookings(
            commonParams,
            dto.bookingIds || [],
            prepared,
            planPercentage,
            paymentMethod,
          );

      if (rows.length === 0) {
        const recurringBookings = prepared.filter(
          (booking) => booking.isRecurring,
        );
        if (recurringBookings.length > 0) {
          const duplicateSeries = await this.databaseService.query(
            `SELECT id, "serviceId"
             FROM "Booking"
             WHERE "clientId" = $1
               AND "isRecurring" = TRUE
               AND "recurringRequestId" IS NULL
               AND status IN ('awaiting_payment', 'pending', 'confirmed', 'completed', 'paid')
               AND ("recurrenceEndDate" IS NULL OR "recurrenceEndDate" > NOW())
               AND "serviceId" IN (SELECT jsonb_array_elements_text($2::jsonb))`,
            [
              clientId,
              JSON.stringify([
                ...new Set(
                  recurringBookings.map((booking) => booking.serviceId),
                ),
              ]),
            ],
          );
          if (duplicateSeries.length > 0) {
            throw new ConflictException(
              'An active recurring appointment already exists for one of the selected services. Manage it from Recurring Appointments before creating another series.',
            );
          }
        }
        throw new ConflictException(
          'One or more bookings are no longer available',
        );
      }
      const created = this.formatCheckout(rows[0]);
      if (paymentMethod === 'wallet') {
        return this.payCheckoutWithWallet(created.id, { userId: clientId });
      }
      return created;
    } catch (error) {
      if ((error as { code?: string })?.code === '23505') {
        const replayed = await this.findByClientAndKey(
          clientId,
          dto.idempotencyKey,
        );
        if (replayed?.requestHash === requestHash) {
          return this.getCheckoutById(replayed.id, { userId: clientId });
        }
        throw new ConflictException(
          'This idempotency key or booking is already attached to another checkout',
        );
      }
      throw error;
    }
  }

  async getCheckout(id: string, access: CheckoutAccess): Promise<any> {
    let checkout = await this.getCheckoutById(id, access);
    if (
      checkout.status === 'awaiting_payment' &&
      new Date(checkout.expiresAt).getTime() <= Date.now()
    ) {
      await this.expireCheckout(id);
      checkout = await this.getCheckoutById(id, access);
    }
    return checkout;
  }

  async cancelCheckout(id: string, access: CheckoutAccess): Promise<any> {
    const checkout = await this.requireCheckout(id);
    this.assertOwner(checkout, access);
    if (checkout.status === 'paid') {
      throw new BadRequestException('Paid checkouts cannot be cancelled');
    }
    await this.expireUnpaidCheckout(id);
    return this.getCheckoutById(id, access);
  }

  async verifyCheckout(
    checkoutId: string,
    transactionId: string,
    access: CheckoutAccess,
  ): Promise<any> {
    const checkout = await this.requireCheckout(checkoutId);
    this.assertOwner(checkout, access);
    return this.verifyAndMarkPaid(checkoutId, transactionId);
  }

  async payCheckoutWithWallet(
    checkoutId: string,
    access: CheckoutAccess,
  ): Promise<any> {
    const checkout = await this.requireCheckout(checkoutId);
    this.assertOwner(checkout, access);

    if (checkout.status === 'paid') {
      if (checkout.paymentMethod === 'wallet') {
        return this.getCheckoutById(checkoutId, { userId: checkout.clientId });
      }
      throw new BadRequestException(
        'Checkout was already paid with another payment method',
      );
    }
    if (checkout.status !== 'awaiting_payment') {
      throw new BadRequestException(`Checkout is ${checkout.status}`);
    }
    if (new Date(checkout.expiresAt).getTime() <= Date.now()) {
      await this.expireCheckout(checkoutId);
      throw new BadRequestException(
        'This checkout has expired. Start a new checkout to continue.',
      );
    }

    const wallets = await this.databaseService.query(
      'SELECT balance FROM "User" WHERE id = $1',
      [checkout.clientId],
    );
    if (wallets.length === 0) {
      throw new NotFoundException('Client not found');
    }
    if (
      this.toCents(wallets[0].balance) < this.toCents(checkout.upfrontAmount)
    ) {
      throw new BadRequestException(
        'Insufficient wallet balance for this checkout',
      );
    }

    const rows = await this.databaseService.query(
      `WITH checkout_lock AS (
         SELECT * FROM "BookingCheckout" WHERE id = $1 FOR UPDATE
       ), eligible AS (
         SELECT b.*, COALESCE(s.duration, 0) AS "durationMinutes"
         FROM "Booking" b
         LEFT JOIN "Service" s ON s.id = b."serviceId"
         WHERE b."checkoutId" = $1
           AND b.status = 'awaiting_payment'
           AND b."paymentStatus" = 'awaiting_payment'
         FOR UPDATE OF b
       ), scopes AS (
         SELECT DISTINCT "businessId", "staffId" FROM eligible
       ), locks AS (
         SELECT pg_advisory_xact_lock(hashtextextended(
           'booking-availability:' || "businessId" || ':' || COALESCE("staffId", '<business>'), 0
         )) AS lock_id
         FROM scopes
       ), recurring_locks AS (
         SELECT r.id, r."clientId", r.status
         FROM "RecurringAppointmentRequest" r
         JOIN "Booking" b ON b."recurringRequestId" = r.id
         WHERE b."checkoutId" = $1
         FOR UPDATE OF r
       ), conflicts AS (
         SELECT e.id
         FROM eligible e
         CROSS JOIN (SELECT COUNT(*) AS lock_count FROM locks) acquired
         JOIN "Booking" other
           ON other."businessId" = e."businessId"
          AND other."staffId" IS NOT DISTINCT FROM e."staffId"
         JOIN "Service" other_service ON other_service.id = other."serviceId"
         WHERE acquired.lock_count = (SELECT COUNT(*) FROM scopes)
           AND other.id <> e.id
           AND other."checkoutId" IS DISTINCT FROM e."checkoutId"
           AND other.status NOT IN ('cancelled', 'rejected', 'expired')
           AND NOT (
             other.status = 'awaiting_payment'
             AND other."checkoutId" IS NOT NULL
             AND EXISTS (
               SELECT 1 FROM "BookingCheckout" expired_hold
               WHERE expired_hold.id = other."checkoutId"
                 AND (
                   expired_hold.status IN ('expired', 'failed', 'refunded')
                   OR (
                     expired_hold.status = 'awaiting_payment'
                     AND expired_hold."expiresAt" <= NOW()
                   )
                 )
             )
           )
           AND other.date < e.date + make_interval(mins => GREATEST(e."durationMinutes", 0))
           AND (other.date + make_interval(mins => COALESCE(other_service.duration, 0))) > e.date
         UNION ALL
         SELECT e.id
         FROM eligible e
         JOIN eligible other
           ON other."businessId" = e."businessId"
          AND other."staffId" IS NOT DISTINCT FROM e."staffId"
          AND e.id < other.id
         WHERE e.date < other.date + make_interval(mins => GREATEST(other."durationMinutes", 0))
           AND other.date < e.date + make_interval(mins => GREATEST(e."durationMinutes", 0))
         UNION ALL
         SELECT e.id FROM eligible e WHERE e.date <= NOW()
       ), expected AS (
         SELECT COUNT(*)::integer AS count FROM "Booking" WHERE "checkoutId" = $1
       ), wallet_debit AS (
         UPDATE "User" u
         SET balance = ROUND(u.balance::numeric - c."upfrontAmount"::numeric, 2),
             "updatedAt" = NOW()
         FROM checkout_lock c
         WHERE u.id = c."clientId"
           AND c.status = 'awaiting_payment'
           AND c."expiresAt" > NOW()
           AND ROUND(c."upfrontAmount"::numeric, 2) > 0
           AND ROUND(u.balance::numeric, 2) >= ROUND(c."upfrontAmount"::numeric, 2)
           AND (SELECT COUNT(*) FROM eligible) = (SELECT count FROM expected)
           AND (SELECT count FROM expected) > 0
           AND NOT EXISTS (SELECT 1 FROM conflicts)
           AND NOT EXISTS (
             SELECT 1 FROM recurring_locks recurring
             WHERE recurring."clientId" <> c."clientId" OR recurring.status <> 'pending'
           )
         RETURNING u.id, u.balance
       ), claimed AS (
         UPDATE "BookingCheckout" c
         SET status = 'paid', "paymentMethod" = 'wallet',
             "verifiedAt" = NOW(), "updatedAt" = NOW()
         FROM wallet_debit d
         WHERE c.id = $1 AND c.status = 'awaiting_payment'
         RETURNING c.*
       ), paid AS (
         UPDATE "Booking" b
         SET status = 'pending', "paymentStatus" = 'held_in_escrow',
             "paymentChannel" = 'wallet',
             "totalRecordedPayment" = "upfrontAmount", "updatedAt" = NOW()
         WHERE b."checkoutId" IN (SELECT id FROM claimed)
           AND b.id IN (SELECT id FROM eligible)
         RETURNING b.*
       ), audit AS (
         INSERT INTO "BookingPayment"
           (id, "bookingId", "checkoutId", "businessId", kind, amount, currency,
            method, status, "providerReference", "idempotencyKey", metadata, "createdAt", "updatedAt")
         SELECT 'booking_payment_' || gen_random_uuid(), b.id, b."checkoutId", b."businessId",
                'wallet_payment', b."upfrontAmount", 'NGN', 'wallet', 'completed',
                'wallet:' || b."checkoutId" || ':' || b.id,
                'wallet:' || b."checkoutId" || ':' || b.id,
                jsonb_build_object('verifiedAt', NOW(), 'source', 'wallet'), NOW(), NOW()
         FROM paid b
       ), recurring AS (
         UPDATE "RecurringAppointmentRequest" r
         SET status = 'paid', "paymentMethod" = 'wallet', "updatedAt" = NOW()
         FROM paid b
         CROSS JOIN recurring_locks locked
         WHERE locked.id = r.id
           AND r.id = b."recurringRequestId" AND r.status = 'pending'
       ), ledger AS (
         INSERT INTO "Transaction"
           (id, "userId", type, amount, status, description, "createdAt", "updatedAt")
         SELECT 'transaction_' || gen_random_uuid(), d.id, 'booking_payment',
                c."upfrontAmount", 'completed',
                'Booking payment from wallet for checkout ' || c.id, NOW(), NOW()
         FROM wallet_debit d
         CROSS JOIN claimed c
       )
       SELECT c.*,
         COALESCE((
           SELECT jsonb_agg(
             to_jsonb(b) || jsonb_build_object(
               'serviceName', s.name,
               'businessOwnerId', bus."ownerId"
             )
           )
           FROM paid b
           LEFT JOIN "Service" s ON s.id = b."serviceId"
           LEFT JOIN "Business" bus ON bus.id = b."businessId"
           WHERE b."checkoutId" = c.id
         ), '[]'::jsonb) AS bookings
       FROM claimed c`,
      [checkoutId],
    );

    if (rows.length === 0) {
      const current = await this.requireCheckout(checkoutId);
      if (current.status === 'paid' && current.paymentMethod === 'wallet') {
        return this.getCheckoutById(checkoutId, { userId: current.clientId });
      }
      if (current.status === 'awaiting_payment') {
        if (new Date(current.expiresAt).getTime() <= Date.now()) {
          await this.expireCheckout(checkoutId);
          throw new BadRequestException(
            'This checkout has expired. Start a new checkout to continue.',
          );
        }
        const balances = await this.databaseService.query(
          'SELECT balance FROM "User" WHERE id = $1',
          [current.clientId],
        );
        if (
          balances.length === 0 ||
          this.toCents(balances[0].balance) <
            this.toCents(current.upfrontAmount)
        ) {
          throw new BadRequestException(
            'Insufficient wallet balance for this checkout',
          );
        }
        throw new ConflictException(
          'This booking is no longer available. Please choose another time.',
        );
      }
      throw new BadRequestException(`Checkout is ${current.status}`);
    }

    const result = this.formatCheckout(rows[0]);
    await this.notifyVerifiedPayment(result);
    return result;
  }

  async verifyWebhook(
    signature: string | undefined,
    payload: any,
  ): Promise<any> {
    if (!this.flutterwaveService.isValidWebhookHash(signature)) {
      throw new UnauthorizedException('Invalid Flutterwave webhook signature');
    }

    const transactionId = String(payload?.data?.id || '');
    const reference = String(payload?.data?.tx_ref || '');
    if (!transactionId || !reference) {
      throw new BadRequestException('Webhook is missing transaction details');
    }

    const rows = await this.databaseService.query(
      'SELECT id FROM "BookingCheckout" WHERE "gatewayReference" = $1',
      [reference],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Checkout not found for webhook reference');
    }
    return this.verifyAndMarkPaid(rows[0].id, transactionId);
  }

  async expireCheckout(checkoutId: string): Promise<void> {
    await this.databaseService.query(
      `WITH claimed AS (
         UPDATE "BookingCheckout"
         SET status = 'expired', "updatedAt" = NOW()
         WHERE id = $1 AND status = 'awaiting_payment' AND "expiresAt" <= NOW()
         RETURNING id
       ), cancelled AS (
         UPDATE "Booking"
         SET status = 'cancelled', "recurringRequestId" = NULL, "updatedAt" = NOW()
         WHERE "checkoutId" IN (SELECT id FROM claimed)
           AND status = 'awaiting_payment'
           AND "paymentStatus" = 'awaiting_payment'
         RETURNING id
       )
       SELECT id FROM claimed`,
      [checkoutId],
    );
  }

  async expireDueCheckouts(): Promise<number> {
    const rows = await this.databaseService.query(
      `SELECT id FROM "BookingCheckout"
       WHERE status = 'awaiting_payment' AND "expiresAt" <= NOW()
       ORDER BY "expiresAt" ASC LIMIT 100`,
    );
    for (const row of rows) {
      await this.expireCheckout(row.id);
    }
    return rows.length;
  }

  private async verifyAndMarkPaid(
    checkoutId: string,
    transactionId: string,
  ): Promise<any> {
    const checkout = await this.requireCheckout(checkoutId);
    if (
      ['paid', 'partially_refunded', 'refunded', 'failed'].includes(
        checkout.status,
      )
    ) {
      if (
        !checkout.gatewayTransactionId ||
        String(checkout.gatewayTransactionId) !== String(transactionId)
      ) {
        throw new ConflictException(
          'Checkout was paid with another transaction',
        );
      }
      return this.getCheckoutById(checkoutId, { userId: checkout.clientId });
    }
    if (!['awaiting_payment', 'expired'].includes(checkout.status)) {
      throw new BadRequestException(`Checkout is ${checkout.status}`);
    }
    const reused = await this.databaseService.query(
      `SELECT id FROM "BookingCheckout"
       WHERE "gatewayTransactionId" = $1 AND id <> $2`,
      [transactionId, checkoutId],
    );
    if (reused.length > 0) {
      throw new ConflictException(
        'Transaction is already linked to another checkout',
      );
    }

    const verified =
      await this.flutterwaveService.verifyTransaction(transactionId);
    if (String(verified.transactionId) !== String(transactionId)) {
      throw new BadRequestException(
        'Flutterwave transaction ID does not match request',
      );
    }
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
      this.toCents(verified.amount) !== this.toCents(checkout.upfrontAmount)
    ) {
      throw new BadRequestException(
        'Flutterwave amount does not match checkout',
      );
    }
    if (verified.reference !== checkout.gatewayReference) {
      throw new BadRequestException(
        'Flutterwave reference does not match checkout',
      );
    }

    try {
      const rows = await this.databaseService.query(
        `WITH eligible AS (
           SELECT b.*, COALESCE(s.duration, 0) AS "durationMinutes"
           FROM "Booking" b
           LEFT JOIN "Service" s ON s.id = b."serviceId"
           WHERE b."checkoutId" = $1
             AND b.status = 'awaiting_payment'
             AND b."paymentStatus" = 'awaiting_payment'
           FOR UPDATE OF b
         ), scopes AS (
           SELECT DISTINCT "businessId", "staffId" FROM eligible
         ), locks AS (
           SELECT pg_advisory_xact_lock(hashtextextended(
             'booking-availability:' || "businessId" || ':' || COALESCE("staffId", '<business>'), 0
           )) AS lock_id
           FROM scopes
         ), recurring_locks AS (
           SELECT r.id, r."clientId", r.status
           FROM "RecurringAppointmentRequest" r
           JOIN "Booking" b ON b."recurringRequestId" = r.id
           WHERE b."checkoutId" = $1
           FOR UPDATE OF r
         ), conflicts AS (
           SELECT e.id
           FROM eligible e
           CROSS JOIN (SELECT COUNT(*) AS lock_count FROM locks) acquired
           JOIN "Booking" other
             ON other."businessId" = e."businessId"
            AND other."staffId" IS NOT DISTINCT FROM e."staffId"
           JOIN "Service" other_service ON other_service.id = other."serviceId"
           WHERE acquired.lock_count = (SELECT COUNT(*) FROM scopes)
             AND other.id <> e.id
             AND other."checkoutId" IS DISTINCT FROM e."checkoutId"
             AND other.status NOT IN ('cancelled', 'rejected', 'expired')
             AND NOT (
               other.status = 'awaiting_payment'
               AND other."checkoutId" IS NOT NULL
               AND EXISTS (
                 SELECT 1 FROM "BookingCheckout" expired_hold
                 WHERE expired_hold.id = other."checkoutId"
                   AND (
                     expired_hold.status IN ('expired', 'failed', 'refunded')
                     OR (
                       expired_hold.status = 'awaiting_payment'
                       AND expired_hold."expiresAt" <= NOW()
                     )
                   )
               )
             )
             AND other.date < e.date + make_interval(mins => GREATEST(e."durationMinutes", 0))
             AND (other.date + make_interval(mins => COALESCE(other_service.duration, 0))) > e.date
           UNION ALL
           SELECT e.id
           FROM eligible e
           JOIN eligible other
             ON other."businessId" = e."businessId"
            AND other."staffId" IS NOT DISTINCT FROM e."staffId"
            AND e.id < other.id
           WHERE e.date < other.date + make_interval(mins => GREATEST(other."durationMinutes", 0))
             AND other.date < e.date + make_interval(mins => GREATEST(e."durationMinutes", 0))
           UNION ALL
           SELECT e.id FROM eligible e WHERE e.date <= NOW()
         ), expected AS (
           SELECT COUNT(*)::integer AS count FROM "Booking" WHERE "checkoutId" = $1
         ), claimed AS (
           UPDATE "BookingCheckout" c
           SET status = 'paid', "gatewayTransactionId" = $2,
               "paymentMethod" = 'flutterwave',
               "verifiedAt" = NOW(), "updatedAt" = NOW()
           WHERE c.id = $1
             AND c.status = 'awaiting_payment'
             AND c."expiresAt" > NOW()
             AND (SELECT COUNT(*) FROM eligible) = (SELECT COUNT(*) FROM expected)
             AND (SELECT count FROM expected) > 0
             AND NOT EXISTS (SELECT 1 FROM conflicts)
             AND NOT EXISTS (
               SELECT 1 FROM recurring_locks recurring
               WHERE recurring."clientId" <> c."clientId" OR recurring.status <> 'pending'
             )
             AND NOT EXISTS (
               SELECT 1 FROM "BookingCheckout" other
               WHERE other."gatewayTransactionId" = $2 AND other.id <> c.id
             )
           RETURNING c.*
         ), paid AS (
           UPDATE "Booking" b
           SET status = 'pending', "paymentStatus" = 'held_in_escrow',
               "totalRecordedPayment" = "upfrontAmount", "updatedAt" = NOW()
           WHERE b."checkoutId" IN (SELECT id FROM claimed)
             AND b.id IN (SELECT id FROM eligible)
           RETURNING b.*
         ), audit AS (
           INSERT INTO "BookingPayment"
             (id, "bookingId", "checkoutId", "businessId", kind, amount, currency,
              method, status, "providerReference", "idempotencyKey", metadata, "createdAt", "updatedAt")
           SELECT 'booking_payment_' || gen_random_uuid(), b.id, b."checkoutId", b."businessId",
                  'gateway_payment', b."upfrontAmount", 'NGN', 'flutterwave', 'completed',
                  $2, 'gateway:' || $1 || ':' || $2 || ':' || b.id,
                  jsonb_build_object('verifiedAt', NOW()), NOW(), NOW()
           FROM paid b
         ), recurring AS (
           UPDATE "RecurringAppointmentRequest" r
           SET status = 'paid', "paymentMethod" = 'flutterwave', "updatedAt" = NOW()
           FROM paid b
           CROSS JOIN recurring_locks locked
           WHERE locked.id = r.id
             AND r.id = b."recurringRequestId" AND r.status = 'pending'
         )
         SELECT c.*,
           COALESCE((
             SELECT jsonb_agg(
               to_jsonb(b) || jsonb_build_object(
                 'serviceName', s.name,
                 'businessOwnerId', bus."ownerId"
               )
             )
             FROM paid b
             LEFT JOIN "Service" s ON s.id = b."serviceId"
             LEFT JOIN "Business" bus ON bus.id = b."businessId"
             WHERE b."checkoutId" = c.id
           ), '[]'::jsonb) AS bookings
         FROM claimed c`,
        [checkoutId, transactionId],
      );

      if (rows.length === 0) {
        const current = await this.requireCheckout(checkoutId);
        if (
          ['paid', 'partially_refunded', 'refunded', 'failed'].includes(
            current.status,
          ) &&
          current.gatewayTransactionId &&
          String(current.gatewayTransactionId) === String(transactionId)
        ) {
          return this.getCheckoutById(checkoutId, { userId: current.clientId });
        }
        if (['awaiting_payment', 'expired'].includes(current.status)) {
          return this.refundVerifiedCheckoutAfterConflict(
            checkoutId,
            transactionId,
          );
        }
        throw new ConflictException(
          'Checkout payment state changed during verification',
        );
      }

      const result = this.formatCheckout(rows[0]);
      await this.notifyVerifiedPayment(result);
      return result;
    } catch (error) {
      if ((error as { code?: string })?.code === '23505') {
        const current = await this.requireCheckout(checkoutId);
        if (
          ['paid', 'partially_refunded', 'refunded', 'failed'].includes(
            current.status,
          ) &&
          current.gatewayTransactionId &&
          String(current.gatewayTransactionId) === String(transactionId)
        ) {
          return this.getCheckoutById(checkoutId, { userId: current.clientId });
        }
        throw new ConflictException(
          'Transaction was linked to another checkout',
        );
      }
      throw error;
    }
  }

  private async refundVerifiedCheckoutAfterConflict(
    checkoutId: string,
    transactionId: string,
  ): Promise<any> {
    const rows = await this.databaseService.query(
      `WITH claimed AS (
         UPDATE "BookingCheckout" c
         SET status = 'failed', "gatewayTransactionId" = $2,
             "verifiedAt" = NOW(), "updatedAt" = NOW()
         WHERE c.id = $1 AND c.status IN ('awaiting_payment', 'expired')
           AND c."gatewayTransactionId" IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM "BookingCheckout" other
             WHERE other."gatewayTransactionId" = $2 AND other.id <> c.id
           )
         RETURNING c.*
       ), cancelled AS (
         UPDATE "Booking" b
         SET status = 'cancelled', "recurringRequestId" = NULL,
             "paymentStatus" = CASE WHEN b."upfrontAmount" > 0
               THEN 'refund_pending' ELSE 'refunded' END,
             "refundAmount" = b."upfrontAmount", "cancellationFee" = 0,
             "platformFeeAmount" = 0, "businessPaymentAmount" = 0,
             "totalRecordedPayment" = b."upfrontAmount",
             "outstandingAmount" = 0, "refundProcessed" = b."upfrontAmount" = 0,
             "updatedAt" = NOW()
         WHERE b."checkoutId" IN (SELECT id FROM claimed)
           AND b."paymentStatus" = 'awaiting_payment'
         RETURNING b.*
       ), captured AS (
         INSERT INTO "BookingPayment"
           (id, "bookingId", "checkoutId", "businessId", kind, amount, currency,
            method, status, "providerReference", "idempotencyKey", metadata,
            "createdAt", "updatedAt")
         SELECT 'booking_payment_' || gen_random_uuid(), b.id, b."checkoutId", b."businessId",
                'gateway_payment', b."upfrontAmount", 'NGN', 'flutterwave', 'completed',
                $2, 'gateway:' || b."checkoutId" || ':' || $2 || ':' || b.id,
                jsonb_build_object('verifiedAt', NOW(), 'bookingConfirmation', 'failed'),
                NOW(), NOW()
         FROM cancelled b WHERE b."upfrontAmount" > 0
       ), audit AS (
         INSERT INTO "BookingPayment"
           (id, "bookingId", "checkoutId", "businessId", kind, amount, currency,
            method, status, "providerReference", "idempotencyKey", metadata,
            "createdAt", "updatedAt")
         SELECT 'booking_payment_' || gen_random_uuid(), b.id, b."checkoutId", b."businessId",
                'gateway_refund', b."upfrontAmount", 'NGN', 'flutterwave', 'pending', NULL,
                'gateway-refund:' || b."checkoutId" || ':' || b.id || ':unavailable',
                jsonb_build_object('reason', 'availability_conflict', 'source', 'verification'),
                NOW(), NOW()
         FROM cancelled b WHERE b."upfrontAmount" > 0
       )
       SELECT c.*,
         COALESCE((
           SELECT jsonb_agg(
             to_jsonb(b) || jsonb_build_object('serviceName', s.name, 'businessOwnerId', bus."ownerId")
           )
           FROM cancelled b
           LEFT JOIN "Service" s ON s.id = b."serviceId"
           LEFT JOIN "Business" bus ON bus.id = b."businessId"
           WHERE b."checkoutId" = c.id
         ), '[]'::jsonb) AS bookings
       FROM claimed c`,
      [checkoutId, transactionId],
    );
    if (rows.length > 0) {
      await this.notificationsService
        .sendPushNotificationToUser(
          rows[0].clientId,
          'Refund initiated',
          'The appointment became unavailable after payment. Your upfront payment is being returned to the original payment method.',
        )
        .catch(() => undefined);
      return this.formatCheckout(rows[0]);
    }

    const current = await this.requireCheckout(checkoutId);
    if (
      ['paid', 'partially_refunded', 'refunded', 'failed'].includes(
        current.status,
      ) &&
      String(current.gatewayTransactionId) === String(transactionId)
    ) {
      return this.getCheckoutById(checkoutId, { userId: current.clientId });
    }
    throw new ConflictException(
      'Checkout payment state changed during verification',
    );
  }

  private async insertCheckoutWithNewBookings(
    params: any[],
    bookings: PreparedBooking[],
    planPercentage: number,
    paymentMethod: string,
  ): Promise<any[]> {
    return this.databaseService.query(
      `WITH prepared AS (
         SELECT * FROM jsonb_to_recordset($11::jsonb) AS v(
           id text, date timestamptz, notes text, "clientId" text, "serviceId" text,
           "businessId" text, "staffId" text, "durationMinutes" integer,
           "isRecurring" boolean, "recurrenceInterval" text, "recurrenceEndDate" timestamptz,
           "recurrencePattern" text, "servicePrice" numeric,
           "serviceHomeServicePrice" numeric, "serviceOnSitePrice" numeric,
           "platformFeeRate" numeric, "appointmentCode" text, "recurringRequestId" text,
           "upfrontAmount" numeric, "outstandingAmount" numeric
         )
       ), scopes AS (
         SELECT DISTINCT "businessId", "staffId" FROM prepared
       ), locks AS (
         SELECT pg_advisory_xact_lock(hashtextextended(
           'booking-availability:' || "businessId" || ':' || COALESCE("staffId", '<business>'), 0
         )) AS lock_id
         FROM scopes
       ), recurring_scopes AS (
         SELECT DISTINCT "clientId", "businessId", "serviceId"
         FROM prepared
         WHERE "isRecurring"
       ), recurring_locks AS (
         SELECT pg_advisory_xact_lock(hashtextextended(
           'recurring-series:' || "clientId" || ':' || "businessId" || ':' || "serviceId", 0
         )) AS lock_id
         FROM recurring_scopes
       ), recurring_requests AS (
         SELECT r.id, r."clientId", r.status
         FROM "RecurringAppointmentRequest" r
         WHERE r.id IN (
           SELECT v."recurringRequestId"
           FROM prepared v
           WHERE v."recurringRequestId" IS NOT NULL
         )
         FOR UPDATE OF r
       ), conflicts AS (
         SELECT v.id
         FROM prepared v
         CROSS JOIN (SELECT COUNT(*) AS lock_count FROM locks) acquired
         JOIN "Booking" b
           ON b."businessId" = v."businessId"
          AND b."staffId" IS NOT DISTINCT FROM v."staffId"
         JOIN "Service" s ON s.id = b."serviceId"
         WHERE acquired.lock_count = (SELECT COUNT(*) FROM scopes)
           AND b.id <> v.id
           AND b.status NOT IN ('cancelled', 'rejected', 'expired')
           AND NOT (
             b.status = 'awaiting_payment'
             AND b."checkoutId" IS NOT NULL
             AND EXISTS (
               SELECT 1 FROM "BookingCheckout" expired_hold
               WHERE expired_hold.id = b."checkoutId"
                 AND (
                   expired_hold.status IN ('expired', 'failed', 'refunded')
                   OR (
                     expired_hold.status = 'awaiting_payment'
                     AND expired_hold."expiresAt" <= NOW()
                   )
                 )
             )
           )
           AND b.date < v.date + make_interval(mins => GREATEST(v."durationMinutes", 0))
           AND (b.date + make_interval(mins => COALESCE(s.duration, 0))) > v.date
         LIMIT 1
       ), new_checkout AS (
         INSERT INTO "BookingCheckout"
           (id, "clientId", status, "planPercentage", currency, "totalAmount",
            "upfrontAmount", "gatewayReference", "idempotencyKey", "requestHash",
            "expiresAt", "paymentMethod", "createdAt", "updatedAt")
         SELECT $1, $2, 'awaiting_payment', $3, 'NGN', $4, $5, $6, $7, $8, $9, $12, NOW(), NOW()
         WHERE NOT EXISTS (SELECT 1 FROM conflicts)
           AND NOT EXISTS (SELECT 1 FROM prepared WHERE date <= NOW())
           AND (SELECT COUNT(*) FROM recurring_locks) = (SELECT COUNT(*) FROM recurring_scopes)
           AND NOT EXISTS (
             SELECT 1
             FROM prepared v
             WHERE v."isRecurring"
               AND EXISTS (
                 SELECT 1
                 FROM "Booking" series
                 WHERE series."clientId" = v."clientId"
                   AND series."businessId" = v."businessId"
                   AND series."serviceId" = v."serviceId"
                   AND series."isRecurring" = TRUE
                   AND series."recurringRequestId" IS NULL
                   AND series.status IN ('awaiting_payment', 'pending', 'confirmed', 'completed', 'paid')
                   AND (series."recurrenceEndDate" IS NULL OR series."recurrenceEndDate" > NOW())
               )
           )
           AND NOT EXISTS (
             SELECT 1
             FROM prepared v
             LEFT JOIN recurring_requests rr ON rr.id = v."recurringRequestId"
             WHERE v."recurringRequestId" IS NOT NULL
               AND (rr.id IS NULL OR rr."clientId" <> v."clientId" OR rr.status <> 'pending')
           )
         RETURNING *
       ), inserted AS (
         INSERT INTO "Booking"
           (id, date, status, "paymentStatus", notes, "clientId", "serviceId", "businessId",
            "staffId", "isRecurring", "recurrenceInterval", "recurrenceEndDate", "recurrencePattern",
            "servicePrice", "serviceHomeServicePrice", "serviceOnSitePrice", "platformFeeRate",
            "appointmentCode", "checkoutId", "recurringRequestId", "paymentPlanPercentage",
            "paymentChannel", "requiresDirectPayment", "upfrontAmount", "directPaymentAmount",
            "totalRecordedPayment", "outstandingAmount", "platformFeeShortfallAmount",
            "gatewayRefundAmount", "directRefundDueAmount", "directRefundRecordedAmount",
            "createdAt", "updatedAt")
         SELECT v.id, v.date, 'awaiting_payment', 'awaiting_payment', v.notes, v."clientId",
                v."serviceId", v."businessId", v."staffId", v."isRecurring", v."recurrenceInterval",
                v."recurrenceEndDate", v."recurrencePattern", v."servicePrice",
                v."serviceHomeServicePrice", v."serviceOnSitePrice", v."platformFeeRate",
                v."appointmentCode", c.id, v."recurringRequestId", $10, 'flutterwave', $10 < 100,
                v."upfrontAmount", 0, 0, v."outstandingAmount", 0, 0, 0, 0, NOW(), NOW()
         FROM new_checkout c
         JOIN prepared v ON TRUE
         RETURNING *
       )
       SELECT c.*,
         COALESCE((
           SELECT jsonb_agg(
             to_jsonb(b) || jsonb_build_object('serviceName', s.name, 'businessOwnerId', bus."ownerId")
           )
           FROM inserted b
           LEFT JOIN "Service" s ON s.id = b."serviceId"
           LEFT JOIN "Business" bus ON bus.id = b."businessId"
           WHERE b."checkoutId" = c.id
         ), '[]'::jsonb) AS bookings
       FROM new_checkout c`,
      [...params, planPercentage, JSON.stringify(bookings), paymentMethod],
    );
  }

  private async linkCheckoutToBookings(
    params: any[],
    bookingIds: string[],
    bookings: PreparedBooking[],
    planPercentage: number,
    paymentMethod: string,
  ): Promise<any[]> {
    return this.databaseService.query(
      `WITH eligible AS (
         SELECT b.*, COALESCE(s.duration, 0) AS "durationMinutes"
         FROM "Booking" b
         LEFT JOIN "Service" s ON s.id = b."serviceId"
         WHERE b.id IN (SELECT jsonb_array_elements_text($10::jsonb))
           AND b."clientId" = $2
           AND b."checkoutId" IS NULL
           AND b.status = 'awaiting_payment'
           AND b."paymentStatus" = 'awaiting_payment'
         FOR UPDATE OF b
       ), scopes AS (
         SELECT DISTINCT "businessId", "staffId" FROM eligible
       ), locks AS (
         SELECT pg_advisory_xact_lock(hashtextextended(
           'booking-availability:' || "businessId" || ':' || COALESCE("staffId", '<business>'), 0
         )) AS lock_id
         FROM scopes
       ), conflicts AS (
         SELECT e.id
         FROM eligible e
         CROSS JOIN (SELECT COUNT(*) AS lock_count FROM locks) acquired
         JOIN "Booking" other
           ON other."businessId" = e."businessId"
          AND other."staffId" IS NOT DISTINCT FROM e."staffId"
         JOIN "Service" other_service ON other_service.id = other."serviceId"
         WHERE acquired.lock_count = (SELECT COUNT(*) FROM scopes)
           AND other.id <> e.id
           AND NOT EXISTS (SELECT 1 FROM eligible grouped WHERE grouped.id = other.id)
           AND other.status NOT IN ('cancelled', 'rejected', 'expired')
           AND NOT (
             other.status = 'awaiting_payment'
             AND other."checkoutId" IS NOT NULL
             AND EXISTS (
               SELECT 1 FROM "BookingCheckout" expired_hold
               WHERE expired_hold.id = other."checkoutId"
                 AND (
                   expired_hold.status IN ('expired', 'failed', 'refunded')
                   OR (
                     expired_hold.status = 'awaiting_payment'
                     AND expired_hold."expiresAt" <= NOW()
                   )
                 )
             )
           )
           AND other.date < e.date + make_interval(mins => GREATEST(e."durationMinutes", 0))
           AND (other.date + make_interval(mins => COALESCE(other_service.duration, 0))) > e.date
         UNION ALL
         SELECT e.id
         FROM eligible e
         JOIN eligible other
           ON other."businessId" = e."businessId"
          AND other."staffId" IS NOT DISTINCT FROM e."staffId"
          AND e.id < other.id
         WHERE e.date < other.date + make_interval(mins => GREATEST(other."durationMinutes", 0))
           AND other.date < e.date + make_interval(mins => GREATEST(e."durationMinutes", 0))
       ), new_checkout AS (
         INSERT INTO "BookingCheckout"
           (id, "clientId", status, "planPercentage", currency, "totalAmount",
            "upfrontAmount", "gatewayReference", "idempotencyKey", "requestHash",
            "expiresAt", "paymentMethod", "createdAt", "updatedAt")
         SELECT $1, $2, 'awaiting_payment', $3, 'NGN', $4, $5, $6, $7, $8, $9, $13, NOW(), NOW()
         WHERE (SELECT COUNT(*) FROM eligible) = jsonb_array_length($10::jsonb)
           AND NOT EXISTS (SELECT 1 FROM eligible WHERE date <= NOW())
           AND NOT EXISTS (SELECT 1 FROM conflicts)
         RETURNING *
       ), linked AS (
         UPDATE "Booking" b
         SET "checkoutId" = c.id, "paymentPlanPercentage" = $11,
             "paymentChannel" = 'flutterwave', "requiresDirectPayment" = $11 < 100,
             "servicePrice" = v."servicePrice",
             "upfrontAmount" = v."upfrontAmount", "outstandingAmount" = v."outstandingAmount",
             "totalRecordedPayment" = 0, "updatedAt" = NOW()
         FROM new_checkout c
         CROSS JOIN jsonb_to_recordset($12::jsonb) AS v(
           id text, "servicePrice" numeric, "upfrontAmount" numeric, "outstandingAmount" numeric
         )
         WHERE v.id = b.id
           AND b.id IN (SELECT id FROM eligible)
         RETURNING b.*
       )
       SELECT c.*,
         COALESCE((
           SELECT jsonb_agg(
             to_jsonb(b) || jsonb_build_object('serviceName', s.name, 'businessOwnerId', bus."ownerId")
           )
           FROM linked b
           LEFT JOIN "Service" s ON s.id = b."serviceId"
           LEFT JOIN "Business" bus ON bus.id = b."businessId"
           WHERE b."checkoutId" = c.id
         ), '[]'::jsonb) AS bookings
       FROM new_checkout c`,
      [
        ...params,
        JSON.stringify(bookingIds),
        planPercentage,
        JSON.stringify(
          bookings.map((booking) => ({
            id: booking.id,
            servicePrice: booking.servicePrice,
            upfrontAmount: booking.upfrontAmount,
            outstandingAmount: booking.outstandingAmount,
          })),
        ),
        paymentMethod,
      ],
    );
  }

  private async prepareNewBookings(
    clientId: string,
    client: any,
    items: CheckoutItemDto[],
  ): Promise<PreparedBooking[]> {
    const serviceIds = [...new Set(items.map((item) => item.serviceId))];
    const services = await this.databaseService.query(
      `SELECT s.* FROM "Service" s
       WHERE s.id IN (SELECT jsonb_array_elements_text($1::jsonb))`,
      [JSON.stringify(serviceIds)],
    );
    const serviceById = new Map(
      services.map((service: any) => [service.id, service]),
    );
    const recurringItems = items.filter((item) => item.isRecurring);
    const recurringServiceIds = [
      ...new Set(recurringItems.map((item) => item.serviceId)),
    ];
    if (recurringItems.length !== recurringServiceIds.length) {
      throw new BadRequestException(
        'A service can only have one recurring series in a checkout',
      );
    }
    if (recurringServiceIds.length > 0) {
      const activeSeries = await this.databaseService.query(
        `SELECT id, "serviceId", status, "paymentStatus", "checkoutId"
         FROM "Booking"
         WHERE "clientId" = $1
           AND "isRecurring" = TRUE
           AND "recurringRequestId" IS NULL
           AND status IN ('awaiting_payment', 'pending', 'confirmed', 'completed', 'paid')
           AND ("recurrenceEndDate" IS NULL OR "recurrenceEndDate" > NOW())
           AND "serviceId" IN (SELECT jsonb_array_elements_text($2::jsonb))
         ORDER BY "createdAt" ASC`,
        [clientId, JSON.stringify(recurringServiceIds)],
      );
      // Only an unpaid previous attempt may be replaced. A series that is
      // already paid (or awaiting vendor acceptance) must not be duplicated.
      const blockingSeries = activeSeries.filter(
        (series: any) =>
          series.status !== 'awaiting_payment' ||
          series.paymentStatus !== 'awaiting_payment',
      );
      if (blockingSeries.length > 0) {
        const service = serviceById.get(blockingSeries[0].serviceId);
        throw new ConflictException(
          `${service?.name || 'This service'} already has an active recurring appointment. Manage it from Recurring Appointments before creating another series.`,
        );
      }
      // A client retrying after abandoning an unpaid checkout should not be
      // blocked by the stale recurring booking it left behind.
      for (const series of activeSeries) {
        await this.cancelUnpaidRecurringAttempt(series);
      }
    }
    const staffIds = items
      .map((item) => item.staffId)
      .filter(Boolean) as string[];
    const staffRows = staffIds.length
      ? await this.databaseService.query(
          `SELECT * FROM "Staff" WHERE id IN (SELECT jsonb_array_elements_text($1::jsonb))`,
          [JSON.stringify([...new Set(staffIds)])],
        )
      : [];
    const staffById = new Map(staffRows.map((staff: any) => [staff.id, staff]));
    const platformFeeRate =
      await this.platformSettingsService.getCompanyProfitPercentage();

    return Promise.all(
      items.map(async (item, index) => {
        const service = serviceById.get(item.serviceId);
        if (!service) {
          throw new BadRequestException(`Service ${item.serviceId} not found`);
        }
        const date = this.parseBookingDate(item.date);
        const notes = this.enhanceNotes(item.notes, client);
        const recurrence = normalizeRecurrence({
          isRecurring: item.isRecurring,
          recurrenceInterval: item.recurrenceInterval,
          recurrenceEndDate: item.recurrenceEndDate,
          recurrencePattern: item.recurrencePattern,
          appointmentDate: date,
        });
        const servicePrice = getBookingServicePrice({
          servicePrice: service.price,
          serviceHomeServicePrice: service.homeServicePrice,
          serviceOnSitePrice: service.onSitePrice,
          notes: item.notes,
        });
        if (servicePrice <= 0) {
          throw new BadRequestException(
            'Service price must be greater than zero',
          );
        }
        if (item.staffId) {
          const staff = staffById.get(item.staffId);
          if (!staff || staff.businessId !== service.businessId) {
            throw new BadRequestException(
              'Staff does not belong to the business',
            );
          }
        }

        return {
          id: randomUUID(),
          date: date.toISOString(),
          notes,
          clientId,
          serviceId: service.id,
          businessId: service.businessId,
          staffId: item.staffId || null,
          durationMinutes: Math.max(0, Number(service.duration) || 0),
          isRecurring: recurrence.isRecurring,
          recurrenceInterval: recurrence.recurrenceInterval,
          recurrenceEndDate:
            recurrence.recurrenceEndDate?.toISOString() ?? null,
          recurrencePattern: recurrence.recurrencePattern,
          servicePrice,
          serviceHomeServicePrice: service.homeServicePrice ?? null,
          serviceOnSitePrice: service.onSitePrice ?? null,
          platformFeeRate,
          appointmentCode: this.generateAppointmentCode(index),
          recurringRequestId: null,
          upfrontAmount: 0,
          outstandingAmount: 0,
        };
      }),
    );
  }

  private async expireClientDueCheckouts(clientId: string): Promise<void> {
    const rows = await this.databaseService.query(
      `SELECT id FROM "BookingCheckout"
       WHERE "clientId" = $1
         AND status = 'awaiting_payment'
         AND "expiresAt" <= NOW()
       ORDER BY "expiresAt" ASC
       LIMIT 50`,
      [clientId],
    );
    for (const row of rows) {
      await this.expireUnpaidCheckout(row.id);
    }
  }

  private async releaseClientUnpaidHolds(
    clientId: string,
    bookings: PreparedBooking[],
  ): Promise<void> {
    if (bookings.length === 0) return;
    const rows = await this.databaseService.query(
      `SELECT b.id, b."checkoutId"
       FROM "Booking" b
       LEFT JOIN "Service" s ON s.id = b."serviceId"
       WHERE b."clientId" = $1
         AND b.status = 'awaiting_payment'
         AND b."paymentStatus" = 'awaiting_payment'
         AND EXISTS (
           SELECT 1
           FROM jsonb_to_recordset($2::jsonb) AS v(
             date timestamptz, "businessId" text, "staffId" text,
             "durationMinutes" integer
           )
           WHERE v."businessId" = b."businessId"
             AND v."staffId" IS NOT DISTINCT FROM b."staffId"
             AND b.date < v.date + make_interval(mins => GREATEST(v."durationMinutes", 0))
             AND v.date < b.date + make_interval(mins => COALESCE(s.duration, 0))
         )`,
      [
        clientId,
        JSON.stringify(
          bookings.map((booking) => ({
            date: booking.date,
            businessId: booking.businessId,
            staffId: booking.staffId,
            durationMinutes: booking.durationMinutes,
          })),
        ),
      ],
    );
    const checkoutIds = new Set<string>();
    for (const row of rows) {
      if (row.checkoutId) {
        checkoutIds.add(row.checkoutId);
      } else {
        await this.cancelUnpaidBooking(row.id);
      }
    }
    for (const checkoutId of checkoutIds) {
      await this.expireUnpaidCheckout(checkoutId);
    }
  }

  private async cancelUnpaidRecurringAttempt(series: any): Promise<void> {
    this.logger.warn(
      `Superseding unpaid recurring booking ${series.id}${
        series.checkoutId ? ` from checkout ${series.checkoutId}` : ''
      } with a new checkout`,
    );
    if (series.checkoutId) {
      await this.expireUnpaidCheckout(series.checkoutId);
    } else {
      await this.cancelUnpaidBooking(series.id);
    }
  }

  private async expireUnpaidCheckout(checkoutId: string): Promise<void> {
    await this.databaseService.query(
      `WITH expired_checkout AS (
         UPDATE "BookingCheckout"
         SET status = 'expired', "updatedAt" = NOW()
         WHERE id = $1 AND status IN ('awaiting_payment', 'expired')
         RETURNING id
       )
       UPDATE "Booking"
       SET status = 'cancelled', "recurringRequestId" = NULL, "updatedAt" = NOW()
       WHERE "checkoutId" = $1
         AND status = 'awaiting_payment'
         AND "paymentStatus" = 'awaiting_payment'
         AND EXISTS (SELECT 1 FROM expired_checkout)`,
      [checkoutId],
    );
  }

  private async cancelUnpaidBooking(bookingId: string): Promise<void> {
    await this.databaseService.query(
      `UPDATE "Booking"
       SET status = 'cancelled', "recurringRequestId" = NULL, "updatedAt" = NOW()
       WHERE id = $1
         AND status = 'awaiting_payment'
         AND "paymentStatus" = 'awaiting_payment'`,
      [bookingId],
    );
  }

  private async prepareExistingBookings(
    clientId: string,
    bookingIds: string[],
  ): Promise<PreparedBooking[]> {
    if (
      bookingIds.length > 50 ||
      new Set(bookingIds).size !== bookingIds.length
    ) {
      throw new BadRequestException(
        'Booking IDs must be unique and at most 50',
      );
    }
    const rows = await this.databaseService.query(
      `SELECT b.*, COALESCE(s.duration, 0) AS "serviceDuration"
       FROM "Booking" b
       LEFT JOIN "Service" s ON s.id = b."serviceId"
       WHERE b.id IN (SELECT jsonb_array_elements_text($1::jsonb))
         AND b."clientId" = $2`,
      [JSON.stringify(bookingIds), clientId],
    );
    if (rows.length !== bookingIds.length) {
      throw new BadRequestException(
        'One or more unpaid bookings were not found',
      );
    }
    const byId = new Map(rows.map((booking: any) => [booking.id, booking]));
    return bookingIds.map((bookingId) => {
      const booking = byId.get(bookingId);
      if (
        !booking ||
        booking.checkoutId ||
        booking.status !== 'awaiting_payment' ||
        booking.paymentStatus !== 'awaiting_payment'
      ) {
        throw new BadRequestException(
          'Only unpaid awaiting bookings can be checked out',
        );
      }
      const servicePrice = getBookingServicePrice(booking);
      return {
        id: booking.id,
        date: new Date(booking.date).toISOString(),
        notes: booking.notes,
        clientId: booking.clientId,
        serviceId: booking.serviceId,
        businessId: booking.businessId,
        staffId: booking.staffId,
        durationMinutes: Math.max(0, Number(booking.serviceDuration) || 0),
        isRecurring: Boolean(booking.isRecurring),
        recurrenceInterval: booking.recurrenceInterval,
        recurrenceEndDate: booking.recurrenceEndDate,
        recurrencePattern: booking.recurrencePattern,
        servicePrice,
        serviceHomeServicePrice: booking.serviceHomeServicePrice,
        serviceOnSitePrice: booking.serviceOnSitePrice,
        platformFeeRate: Number(booking.platformFeeRate),
        appointmentCode: booking.appointmentCode,
        recurringRequestId: booking.recurringRequestId,
        upfrontAmount: 0,
        outstandingAmount: 0,
      };
    });
  }

  private async prepareRecurringBooking(
    clientId: string,
    client: any,
    recurringRequestId: string,
  ): Promise<PreparedBooking[]> {
    const rows = await this.databaseService.query(
      `SELECT r.id, r."businessId", r."serviceId", r."clientId", r."staffId",
              r."scheduledDate", r."servicePrice", r."serviceDuration",
              s.name AS "serviceName", s."businessId" AS "serviceBusinessId",
              original."isRecurring" AS "originalIsRecurring",
              original."recurrenceInterval" AS "originalRecurrenceInterval",
              original."recurrenceEndDate" AS "originalRecurrenceEndDate",
              original."recurrencePattern" AS "originalRecurrencePattern"
       FROM "RecurringAppointmentRequest" r
       JOIN "Service" s ON s.id = r."serviceId"
       JOIN "Booking" original ON original.id = r."originalBookingId"
       WHERE r.id = $1`,
      [recurringRequestId],
    );
    const request = rows[0];
    if (
      !request ||
      request.clientId !== clientId ||
      request.status !== 'pending'
    ) {
      throw new BadRequestException(
        'Recurring request is not available for payment',
      );
    }
    if (request.businessId !== request.serviceBusinessId) {
      throw new BadRequestException('Recurring service is no longer available');
    }
    const date = new Date(request.scheduledDate);
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Recurring appointment date must be in the future',
      );
    }
    if (!request.originalIsRecurring) {
      throw new BadRequestException(
        'This appointment series is no longer recurring',
      );
    }
    const recurrence = normalizeRecurrence({
      isRecurring: true,
      recurrenceInterval: request.originalRecurrenceInterval,
      recurrenceEndDate: request.originalRecurrenceEndDate,
      recurrencePattern: request.originalRecurrencePattern,
      appointmentDate: date,
    });
    if (request.staffId) {
      const staff = await this.databaseService.query(
        'SELECT * FROM "Staff" WHERE id = $1',
        [request.staffId],
      );
      if (staff.length === 0 || staff[0].businessId !== request.businessId) {
        throw new BadRequestException('Staff does not belong to the business');
      }
    }
    const servicePrice = roundMoney(Number(request.servicePrice));
    if (servicePrice <= 0) {
      throw new BadRequestException(
        'Recurring service price must be greater than zero',
      );
    }
    const platformFeeRate =
      await this.platformSettingsService.getCompanyProfitPercentage();
    return [
      {
        id: randomUUID(),
        date: date.toISOString(),
        notes: this.enhanceNotes(undefined, client),
        clientId,
        serviceId: request.serviceId,
        businessId: request.businessId,
        staffId: request.staffId || null,
        durationMinutes: Math.max(0, Number(request.serviceDuration) || 0),
        isRecurring: true,
        recurrenceInterval: recurrence.recurrenceInterval,
        recurrenceEndDate: recurrence.recurrenceEndDate?.toISOString() ?? null,
        recurrencePattern: recurrence.recurrencePattern,
        servicePrice,
        serviceHomeServicePrice: null,
        serviceOnSitePrice: null,
        platformFeeRate,
        appointmentCode: this.generateAppointmentCode(0),
        recurringRequestId,
        upfrontAmount: 0,
        outstandingAmount: 0,
      },
    ];
  }

  private async assertPreparedAvailability(
    bookings: PreparedBooking[],
  ): Promise<void> {
    for (let first = 0; first < bookings.length; first += 1) {
      const booking = bookings[first];
      const start = new Date(booking.date).getTime();
      if (!Number.isFinite(start) || start <= Date.now()) {
        throw new BadRequestException(
          'Appointment date must be a valid future date',
        );
      }
      for (let second = first + 1; second < bookings.length; second += 1) {
        const other = bookings[second];
        const otherStart = new Date(other.date).getTime();
        if (
          booking.businessId === other.businessId &&
          booking.staffId === other.staffId &&
          start < otherStart + other.durationMinutes * 60_000 &&
          otherStart < start + booking.durationMinutes * 60_000
        ) {
          throw new BadRequestException(
            'Two services in this checkout overlap for the selected staff/time',
          );
        }
      }
    }

    const conflicts = await this.databaseService.query(
      `SELECT v.id
       FROM jsonb_to_recordset($1::jsonb) AS v(
         id text, date timestamptz, "businessId" text, "staffId" text, "durationMinutes" integer
       )
       JOIN "Booking" b
         ON b."businessId" = v."businessId"
        AND b."staffId" IS NOT DISTINCT FROM v."staffId"
       JOIN "Service" s ON s.id = b."serviceId"
       WHERE b.id <> v.id
         AND b.status NOT IN ('cancelled', 'rejected', 'expired')
         AND NOT (
           b.status = 'awaiting_payment'
           AND b."checkoutId" IS NOT NULL
           AND EXISTS (
             SELECT 1 FROM "BookingCheckout" expired_hold
             WHERE expired_hold.id = b."checkoutId"
               AND (
                 expired_hold.status IN ('expired', 'failed', 'refunded')
                 OR (
                   expired_hold.status = 'awaiting_payment'
                   AND expired_hold."expiresAt" <= NOW()
                 )
               )
           )
         )
         AND b.date < v.date + make_interval(mins => GREATEST(v."durationMinutes", 0))
         AND (b.date + make_interval(mins => COALESCE(s.duration, 0))) > v.date
       LIMIT 1`,
      [
        JSON.stringify(
          bookings.map((booking) => ({
            id: booking.id,
            date: booking.date,
            businessId: booking.businessId,
            staffId: booking.staffId,
            durationMinutes: booking.durationMinutes,
          })),
        ),
      ],
    );
    if (conflicts.length > 0) {
      throw new BadRequestException(
        'The selected staff/time is no longer available',
      );
    }
  }

  private async getCheckoutById(
    checkoutId: string,
    access: CheckoutAccess,
  ): Promise<any> {
    const rows = await this.databaseService.query(
      `SELECT c.*,
         COALESCE((
           SELECT jsonb_agg(
             to_jsonb(b) || jsonb_build_object('serviceName', s.name, 'businessOwnerId', bus."ownerId")
           )
           FROM "Booking" b
           LEFT JOIN "Service" s ON s.id = b."serviceId"
           LEFT JOIN "Business" bus ON bus.id = b."businessId"
           WHERE b."checkoutId" = c.id
         ), '[]'::jsonb) AS bookings
       FROM "BookingCheckout" c
       WHERE c.id = $1`,
      [checkoutId],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Checkout not found');
    }
    this.assertOwner(rows[0], access);
    return this.formatCheckout(rows[0]);
  }

  private async requireCheckout(checkoutId: string): Promise<any> {
    const rows = await this.databaseService.query(
      'SELECT * FROM "BookingCheckout" WHERE id = $1',
      [checkoutId],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Checkout not found');
    }
    return rows[0];
  }

  private async findByClientAndKey(
    clientId: string,
    idempotencyKey: string,
  ): Promise<any | null> {
    const rows = await this.databaseService.query(
      `SELECT * FROM "BookingCheckout" WHERE "clientId" = $1 AND "idempotencyKey" = $2`,
      [clientId, idempotencyKey],
    );
    return rows[0] || null;
  }

  private assertOwner(checkout: any, access: CheckoutAccess): void {
    const role = access.role?.toLowerCase();
    if (
      checkout.clientId !== access.userId &&
      role !== 'admin' &&
      role !== 'super_admin'
    ) {
      throw new ForbiddenException('You do not own this checkout');
    }
  }

  private formatCheckout(checkout: any): any {
    return {
      ...checkout,
      totalAmount: Number(checkout.totalAmount),
      upfrontAmount: Number(checkout.upfrontAmount),
      bookings: (checkout.bookings || []).map((booking: any) => ({
        ...booking,
        servicePrice: Number(booking.servicePrice),
        upfrontAmount: Number(booking.upfrontAmount),
        directPaymentAmount: Number(booking.directPaymentAmount || 0),
        totalRecordedPayment: Number(booking.totalRecordedPayment || 0),
        outstandingAmount: Number(booking.outstandingAmount || 0),
      })),
    };
  }

  private async notifyVerifiedPayment(checkout: any): Promise<void> {
    const businessOwners = new Set<string>();
    for (const booking of checkout.bookings || []) {
      if (booking.businessOwnerId) businessOwners.add(booking.businessOwnerId);
    }
    const notifications: Promise<unknown>[] = [
      this.notificationsService.sendPushNotificationToUser(
        checkout.clientId,
        'Payment confirmed',
        `Your ₦${checkout.upfrontAmount.toFixed(2)} booking payment is confirmed.`,
      ),
    ];
    for (const ownerId of businessOwners) {
      notifications.push(
        this.notificationsService.sendPushNotificationToUser(
          ownerId,
          'New paid booking',
          'A client payment has been confirmed. Review the new appointment.',
        ),
      );
    }
    await Promise.allSettled(notifications);
  }

  private normalizePlan(value: unknown): number {
    try {
      return normalizeInstallmentPlan(value);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
  }

  private hashRequest(dto: CreateCheckoutDto): string {
    return createHash('sha256').update(this.stableStringify(dto)).digest('hex');
  }

  private stableStringify(value: unknown): string {
    if (Array.isArray(value)) {
      return `[${value.map((item) => this.stableStringify(item)).join(',')}]`;
    }
    if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      return `{${Object.keys(record)
        .sort()
        .map(
          (key) =>
            `${JSON.stringify(key)}:${this.stableStringify(record[key])}`,
        )
        .join(',')}}`;
    }
    return JSON.stringify(value);
  }

  private parseBookingDate(value: string): Date {
    let date: Date;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [year, month, day] = value.split('-').map(Number);
      date = new Date(year, month - 1, day);
    } else {
      date = new Date(value);
    }
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Appointment date must be a valid future date',
      );
    }
    return date;
  }

  private enhanceNotes(notes: string | null | undefined, client: any): string {
    const contact: string[] = [];
    if (client.phoneNumber) contact.push(`Phone: ${client.phoneNumber}`);
    if (client.address) contact.push(`Address: ${client.address}`);
    if (contact.length === 0) return notes || '';
    const suffix = `Customer Contact: ${contact.join(' | ')}`;
    return notes ? `${notes}\n${suffix}` : suffix;
  }

  private generateAppointmentCode(index: number): string {
    return String(
      (randomInt(100000, 1000000) + index * 7919) % 1000000,
    ).padStart(6, '0');
  }

  private getExpiryMinutes(): number {
    const configured = Number(
      process.env.BOOKING_CHECKOUT_EXPIRY_MINUTES || 30,
    );
    return Number.isFinite(configured) && configured > 0 ? configured : 30;
  }

  private toCents(value: unknown): number {
    return Math.round(Number(value) * 100);
  }
}

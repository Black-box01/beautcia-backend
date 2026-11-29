import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Client } from 'pg';

const databaseUrl = process.env.DATABASE_URL;
const runIntegration = process.env.RUN_RECURRING_MIGRATION_TEST === 'true';
const integrationDescribe = runIntegration && databaseUrl ? describe : describe.skip;

const baseSchema = `
  CREATE TABLE "Business" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL
  );
  CREATE TABLE "Service" (
    "id" TEXT PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" NUMERIC(12, 2),
    "homeServicePrice" NUMERIC(12, 2),
    "onSitePrice" NUMERIC(12, 2),
    "duration" INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE "Booking" (
    "id" TEXT PRIMARY KEY,
    "date" TIMESTAMPTZ(6) NOT NULL,
    "status" TEXT NOT NULL,
    "paymentStatus" TEXT,
    "notes" TEXT,
    "clientId" TEXT,
    "serviceId" TEXT,
    "businessId" TEXT,
    "staffId" TEXT,
    "servicePrice" NUMERIC(12, 2),
    "serviceHomeServicePrice" NUMERIC(12, 2),
    "serviceOnSitePrice" NUMERIC(12, 2),
    "platformFeeRate" NUMERIC(12, 2),
    "isRecurring" BOOLEAN NOT NULL DEFAULT FALSE,
    "recurrenceInterval" TEXT,
    "recurrenceEndDate" TIMESTAMPTZ(6),
    "recurrencePattern" TEXT,
    "recurringRequestId" TEXT,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
  );
`;

const reducedRequestTable = `
  CREATE TABLE "RecurringAppointmentRequest" (
    "id" TEXT PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "scheduledDate" TIMESTAMPTZ(6) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "paymentMethod" TEXT,
    "originalBookingId" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
  );
`;

async function withIsolatedSchema(
  scenario: 'fresh' | 'reduced',
  assertions: (client: Client) => Promise<void>,
) {
  const client = new Client({ connectionString: databaseUrl });
  const schema = `recurring_test_${randomUUID().replace(/-/g, '')}`;
  await client.connect();
  await client.query('BEGIN');
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query(baseSchema);
    if (scenario === 'reduced') {
      await client.query(reducedRequestTable);
    }

    await client.query(`
      INSERT INTO "Business" (id, name) VALUES ('business_1', 'Beauty Studio');
      INSERT INTO "Service"
        (id, "businessId", name, price, "homeServicePrice", "onSitePrice", duration)
      VALUES
        ('service_1', 'business_1', 'Braiding', 1000, 1200, 1500, 60);
      INSERT INTO "Booking"
        (id, date, status, "paymentStatus", notes, "clientId", "serviceId",
         "businessId", "servicePrice", "serviceHomeServicePrice", "serviceOnSitePrice",
         "isRecurring", "recurrenceInterval", "recurrencePattern")
      VALUES
        ('booking_root', '2030-01-31T10:00:00Z', 'confirmed', 'held_in_escrow',
         'Location preference: home', 'client_1', 'service_1', 'business_1',
         1200, 1200, 1500, TRUE, 'monthly', NULL);
    `);
    if (scenario === 'reduced') {
      await client.query(`
        INSERT INTO "RecurringAppointmentRequest"
          (id, "businessId", "serviceId", "clientId", "scheduledDate", status,
           "originalBookingId")
        VALUES
          ('request_existing', 'business_1', 'service_1', 'client_1',
           '2030-02-28T10:00:00Z', 'pending', 'booking_root');
      `);
    }

    const migration = readFileSync(
      resolve(
        __dirname,
        '../../prisma/migrations/20261129000000_recurring_appointments_and_reminders/migration.sql',
      ),
      'utf8',
    )
      .replace(/^\s*BEGIN;\s*$/im, '')
      .replace(/^\s*COMMIT;\s*$/im, '');
    await client.query(migration);
    await assertions(client);
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
}

integrationDescribe('recurring and reminder migration integration', () => {
  jest.setTimeout(60_000);

  it('converges a fresh schema and installs working triggers', async () => {
    await withIsolatedSchema('fresh', async (client) => {
      const queued = await client.query(
        'SELECT "originalBookingId" FROM "RecurringGenerationQueue"',
      );
      expect(queued.rowCount).toBe(1);

      const reminders = await client.query(
        'SELECT channel, kind, status FROM "AppointmentReminderDelivery"',
      );
      expect(reminders.rowCount).toBe(4);
      expect(new Set(reminders.rows.map((row) => row.channel))).toEqual(
        new Set(['push', 'email']),
      );

      await client.query(`
        UPDATE "Booking"
        SET "recurrenceInterval" = 'weekly'
        WHERE id = 'booking_root'
      `);
      expect(
        (await client.query('SELECT COUNT(*)::int AS count FROM "RecurringGenerationQueue"'))
          .rows[0].count,
      ).toBe(1);

      await client.query(`
        UPDATE "AppointmentReminderDelivery"
        SET status = 'unavailable'
        WHERE id = (SELECT id FROM "AppointmentReminderDelivery" LIMIT 1)
      `);

      await client.query(`
        UPDATE "Booking"
        SET date = '2030-02-15T10:00:00Z'
        WHERE id = 'booking_root'
      `);
      const afterReschedule = await client.query(`
        SELECT status, COUNT(*)::int AS count
        FROM "AppointmentReminderDelivery"
        GROUP BY status
        ORDER BY status
      `);
      expect(afterReschedule.rows).toEqual([
        { status: 'pending', count: 4 },
        { status: 'skipped', count: 3 },
        { status: 'unavailable', count: 1 },
      ]);

      await client.query(`
        UPDATE "Booking"
        SET status = 'cancelled'
        WHERE id = 'booking_root'
      `);
      expect(
        (
          await client.query(
            "SELECT COUNT(*)::int AS count FROM \"AppointmentReminderDelivery\" WHERE status = 'pending'",
          )
        ).rows[0].count,
      ).toBe(0);

      await client.query(`
        UPDATE "Booking"
        SET status = 'confirmed'
        WHERE id = 'booking_root'
      `);
      expect(
        (
          await client.query(
            "SELECT COUNT(*)::int AS count FROM \"AppointmentReminderDelivery\" WHERE status = 'pending'",
          )
        ).rows[0].count,
      ).toBe(4);

      await client.query(`
        UPDATE "Booking"
        SET "recurrenceEndDate" = NOW() - INTERVAL '1 day'
        WHERE id = 'booking_root'
      `);
      expect(
        (await client.query('SELECT COUNT(*)::int AS count FROM "RecurringGenerationQueue"'))
          .rows[0].count,
      ).toBe(0);
    });
  });

  it('repairs and backfills the reduced production-like request table', async () => {
    await withIsolatedSchema('reduced', async (client) => {
      const columns = await client.query(`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'RecurringAppointmentRequest'
      `);
      expect(new Set(columns.rows.map((row) => row.column_name))).toEqual(
        new Set([
          'id',
          'businessId',
          'serviceId',
          'clientId',
          'staffId',
          'scheduledDate',
          'servicePrice',
          'serviceDuration',
          'occurrenceNumber',
          'status',
          'paymentMethod',
          'originalBookingId',
          'createdAt',
          'updatedAt',
        ]),
      );

      const request = await client.query(`
        SELECT "servicePrice", "serviceDuration", "occurrenceNumber"
        FROM "RecurringAppointmentRequest"
        WHERE id = 'request_existing'
      `);
      expect(request.rows[0]).toEqual({
        servicePrice: '1200.00',
        serviceDuration: 60,
        occurrenceNumber: 1,
      });

      expect(
        (await client.query('SELECT COUNT(*)::int AS count FROM "RecurringGenerationQueue"'))
          .rows[0].count,
      ).toBe(1);
      expect(
        (await client.query('SELECT COUNT(*)::int AS count FROM "AppointmentReminderDelivery"'))
          .rows[0].count,
      ).toBe(4);

      await client.query(`
        INSERT INTO "RecurringAppointmentRequest"
          (id, "businessId", "serviceId", "clientId", "scheduledDate", status,
           "servicePrice", "serviceDuration", "occurrenceNumber", "originalBookingId")
        VALUES
          ('request_paid', 'business_1', 'service_1', 'client_1',
           '2030-03-31T10:00:00Z', 'paid', 1200, 60, 2, 'booking_root')
      `);
      expect(
        (await client.query('SELECT COUNT(*)::int AS count FROM "RecurringGenerationQueue"'))
          .rows[0].count,
      ).toBe(1);

      await client.query(`
        UPDATE "Booking"
        SET "recurrenceEndDate" = NOW() - INTERVAL '1 day'
        WHERE id = 'booking_root'
      `);
      expect(
        (await client.query('SELECT COUNT(*)::int AS count FROM "RecurringGenerationQueue"'))
          .rows[0].count,
      ).toBe(0);

      await client.query(`
        UPDATE "RecurringAppointmentRequest"
        SET status = 'skipped'
        WHERE id = 'request_existing'
      `);
      expect(
        (await client.query('SELECT COUNT(*)::int AS count FROM "RecurringGenerationQueue"'))
          .rows[0].count,
      ).toBe(0);
    });
  });
});

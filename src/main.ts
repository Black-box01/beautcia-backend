import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import {
  ExpressAdapter,
  NestExpressApplication,
} from '@nestjs/platform-express';
import express from 'express';
import compression from 'compression';
import { join } from 'path';
import { AuditLogInterceptor } from './audit-log/audit-log.interceptor';
import { AuditLogService } from './audit-log/audit-log.service';
import { DatabaseService } from './database/database.service';

// Allowed origins for CORS
const ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
  'http://localhost:3003',
  'http://localhost:3004',
  'http://localhost:3005',
  'http://localhost:3006',
  'http://localhost:3007',
  'http://localhost:3008',
  'http://localhost:3009',
  'http://localhost:3010',
  'http://192.168.121.75:3000',
  'http://192.168.121.75:3001',
  'http://192.168.121.75:3005',
  'http://192.168.121.75:3006',
  'http://192.168.121.75:3008',
  'http://192.168.121.75:3009',
  'https://beautcia-admin.vercel.app',
  'https://beautcia-frontend.vercel.app',
  'https://dashboard.beautcia.com',
  'https://beautcia-backend.vercel.app',
  // Production marketing site (custom domain; apex redirects to www)
  'https://www.beautcia.com',
  'https://beautcia.com',
];

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (origin.endsWith('.vercel.app')) return true;
  if (/\.beautcia\.com$/i.test(origin)) return true;
  // Allow any localhost / loopback dev port
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  // Allow local network dev hosts (e.g. testing on a phone over LAN)
  if (/^https?:\/\/192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(origin))
    return true;
  return false;
}

// Create a cached instance of the NestJS app for Vercel
let cachedApp: any = null;

async function getOrCreateApp() {
  if (!cachedApp) {
    console.log('Creating new NestJS app instance');
    console.log('Environment variables:', {
      VERCEL: process.env.VERCEL,
      DATABASE_URL: process.env.DATABASE_URL ? 'SET' : 'NOT SET',
      JWT_SECRET: process.env.JWT_SECRET ? 'SET' : 'NOT SET',
      PORT: process.env.PORT,
      HOST: process.env.HOST,
    });

    // Check if required environment variables are set
    if (!process.env.DATABASE_URL) {
      console.error('ERROR: DATABASE_URL environment variable is not set!');
    }

    if (!process.env.JWT_SECRET) {
      console.warn(
        'WARNING: JWT_SECRET environment variable is not set! Using fallback value.',
      );
    }

    const expressApp = express();

    // Gzip JSON responses — list endpoints return 100s of KB of JSON, which
    // compresses ~10x and directly cuts mobile download time on slow networks.
    expressApp.use(compression());

    // Serve static files from the public directory
    expressApp.use(express.static(join(__dirname, 'public')));

    const app = await NestFactory.create<NestExpressApplication>(
      AppModule,
      new ExpressAdapter(expressApp),
    );

    // Enable CORS so the Expo app and Admin dashboard can reach this API
    app.enableCors({
      origin: (origin, callback) => {
        // Allow requests with no origin (server-to-server, curl, etc.)
        if (!origin) return callback(null, true);
        if (isAllowedOrigin(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
      credentials: true,
      allowedHeaders: 'Content-Type, Accept, Authorization, X-Requested-With',
    });

    // Enable shutdown hooks for scheduled tasks
    app.enableShutdownHooks();

    await app.init();

    // Register global audit log interceptor (safe — app still works if this fails)
    try {
      const auditLogService = app.get(AuditLogService);
      app.useGlobalInterceptors(new AuditLogInterceptor(auditLogService));
    } catch (err) {
      console.warn(
        'Audit log interceptor not registered:',
        (err as Error).message,
      );
    }

    cachedApp = expressApp;
    console.log('NestJS app initialized successfully');
  }
  return cachedApp;
}

// Set CORS headers on the response — called for EVERY request including errors
function setCorsHeaders(req: any, res: any) {
  const origin = req.headers?.origin || '';
  if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate',
  );
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
  );
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, Authorization, X-Requested-With',
  );
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Max-Age', '86400');
}

// Vercel serverless function handler
async function handler(req: any, res: any) {
  // Always set CORS headers first — even if everything else fails
  setCorsHeaders(req, res);

  // Handle preflight OPTIONS request immediately
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    console.log('Vercel handler called:', req.method, req.url);
    const app = await getOrCreateApp();
    app(req, res);
  } catch (error) {
    console.error('Error in Vercel handler:', error);
    // CORS headers already set above — safe to send error response
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

// Export the handler as default for Vercel
export default handler;

// Traditional server bootstrap for local development
async function bootstrap() {
  console.log('Starting local development server');
  console.log('Environment variables:', {
    VERCEL: process.env.VERCEL,
    DATABASE_URL: process.env.DATABASE_URL ? 'SET' : 'NOT SET',
    JWT_SECRET: process.env.JWT_SECRET ? 'SET' : 'NOT SET',
    PORT: process.env.PORT,
    HOST: process.env.HOST,
  });

  // Check if required environment variables are set
  if (!process.env.DATABASE_URL) {
    console.error('ERROR: DATABASE_URL environment variable is not set!');
  }

  if (!process.env.JWT_SECRET) {
    console.warn(
      'WARNING: JWT_SECRET environment variable is not set! Using fallback value.',
    );
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Register global audit log interceptor (safe — app still works if this fails)
  try {
    const auditLogService = app.get(AuditLogService);
    app.useGlobalInterceptors(new AuditLogInterceptor(auditLogService));
  } catch (err) {
    console.warn(
      'Audit log interceptor not registered:',
      (err as Error).message,
    );
  }

  // Enable CORS so the Expo app and Admin dashboard can reach this API
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
    allowedHeaders: 'Content-Type, Accept, Authorization, X-Requested-With',
  });

  // Enable shutdown hooks for scheduled tasks
  app.enableShutdownHooks();

  // Serve static files from the public directory
  app.useStaticAssets(join(__dirname, 'public'));

  // Keep recurring/reminder bootstrap additive so older databases converge with
  // the Prisma migration. One-time data backfills remain in the migration.
  try {
    const databaseService = app.get(DatabaseService);
    const recurringSchemaStatements = [
      `CREATE TABLE IF NOT EXISTS "RecurringAppointmentRequest" (
        "id" TEXT NOT NULL DEFAULT ('rar_'::text || gen_random_uuid()),
        "businessId" TEXT NOT NULL,
        "serviceId" TEXT NOT NULL,
        "clientId" TEXT NOT NULL,
        "staffId" TEXT,
        "scheduledDate" TIMESTAMPTZ(6) NOT NULL,
        "servicePrice" NUMERIC(12, 2),
        "serviceDuration" INTEGER NOT NULL DEFAULT 0,
        "occurrenceNumber" INTEGER NOT NULL DEFAULT 1,
        "status" TEXT NOT NULL DEFAULT 'pending',
        "paymentMethod" TEXT,
        "originalBookingId" TEXT,
        "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
        CONSTRAINT "RecurringAppointmentRequest_pkey" PRIMARY KEY ("id")
      )`,
      `ALTER TABLE "RecurringAppointmentRequest"
        ADD COLUMN IF NOT EXISTS "staffId" TEXT,
        ADD COLUMN IF NOT EXISTS "servicePrice" NUMERIC(12, 2),
        ADD COLUMN IF NOT EXISTS "serviceDuration" INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "occurrenceNumber" INTEGER NOT NULL DEFAULT 1`,
      `CREATE TABLE IF NOT EXISTS "RecurringGenerationQueue" (
        "originalBookingId" TEXT PRIMARY KEY REFERENCES "Booking"("id") ON DELETE CASCADE,
        "lastScheduledDate" TIMESTAMPTZ(6) NOT NULL,
        "readyAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
        "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'processing')),
        "claimedAt" TIMESTAMPTZ(6),
        "attempts" INTEGER NOT NULL DEFAULT 0,
        "lastError" TEXT,
        "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS "AppointmentReminderDelivery" (
        "id" TEXT PRIMARY KEY DEFAULT ('appt_reminder_'::text || gen_random_uuid()),
        "bookingId" TEXT NOT NULL REFERENCES "Booking"("id") ON DELETE CASCADE,
        "appointmentDate" TIMESTAMPTZ(6) NOT NULL,
        "kind" TEXT NOT NULL CHECK ("kind" IN ('24h', '48h')),
        "channel" TEXT NOT NULL CHECK ("channel" IN ('push', 'email')),
        "scheduledFor" TIMESTAMPTZ(6) NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'pending'
          CHECK ("status" IN ('pending', 'sending', 'sent', 'skipped', 'failed', 'unavailable')),
        "attempts" INTEGER NOT NULL DEFAULT 0,
        "nextAttemptAt" TIMESTAMPTZ(6) NOT NULL,
        "claimedAt" TIMESTAMPTZ(6),
        "sentAt" TIMESTAMPTZ(6),
        "lastError" TEXT,
        "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
        CONSTRAINT "AppointmentReminderDelivery_unique_occurrence"
          UNIQUE ("bookingId", "appointmentDate", "kind", "channel")
      )`,
      `DO $$
       BEGIN
         ALTER TABLE "AppointmentReminderDelivery"
           DROP CONSTRAINT IF EXISTS "AppointmentReminderDelivery_status_check";
         ALTER TABLE "AppointmentReminderDelivery"
           ADD CONSTRAINT "AppointmentReminderDelivery_status_check"
           CHECK ("status" IN ('pending', 'sending', 'sent', 'skipped', 'failed', 'unavailable'));
       END
       $$`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "ux_recurring_request_series_date"
        ON "RecurringAppointmentRequest" ("originalBookingId", "scheduledDate")
        WHERE "originalBookingId" IS NOT NULL`,
      `CREATE INDEX IF NOT EXISTS "idx_recurring_request_due"
        ON "RecurringAppointmentRequest" ("status", "scheduledDate") WHERE "status" = 'pending'`,
      `CREATE INDEX IF NOT EXISTS "idx_recurring_generation_ready"
        ON "RecurringGenerationQueue" ("readyAt", "originalBookingId") WHERE "status" = 'pending'`,
      `CREATE INDEX IF NOT EXISTS "idx_recurring_generation_lease"
        ON "RecurringGenerationQueue" ("claimedAt", "originalBookingId") WHERE "status" = 'processing'`,
      `CREATE INDEX IF NOT EXISTS "idx_appointment_reminder_due"
        ON "AppointmentReminderDelivery" ("nextAttemptAt", "id") WHERE "status" = 'pending'`,
      `CREATE INDEX IF NOT EXISTS "idx_appointment_reminder_lease"
        ON "AppointmentReminderDelivery" ("claimedAt", "id") WHERE "status" = 'sending'`,
      `CREATE INDEX IF NOT EXISTS "idx_appointment_reminder_booking"
        ON "AppointmentReminderDelivery" ("bookingId", "status")`,
      `CREATE INDEX IF NOT EXISTS "idx_booking_confirmed_upcoming"
        ON "Booking" ("date") WHERE "status" = 'confirmed'`,
    ];
    const recurringTriggerStatements = [
      `CREATE OR REPLACE FUNCTION "beautcia_refresh_booking_reminders"()
       RETURNS trigger
       LANGUAGE plpgsql
       AS $$
       BEGIN
         IF TG_OP = 'INSERT' THEN
           IF NEW.status = 'confirmed' THEN
             INSERT INTO "AppointmentReminderDelivery"
               ("bookingId", "appointmentDate", "kind", "channel", "scheduledFor",
                "status", "attempts", "nextAttemptAt", "createdAt", "updatedAt")
             SELECT NEW.id, NEW.date, reminder.kind, channel.channel,
                    NEW.date - reminder.reminder_offset, 'pending', 0,
                    NEW.date - reminder.reminder_offset, NOW(), NOW()
             FROM (VALUES
               ('48h', INTERVAL '48 hours'),
               ('24h', INTERVAL '24 hours')
             ) AS reminder(kind, reminder_offset)
             CROSS JOIN (VALUES ('push'), ('email')) AS channel(channel)
             ON CONFLICT ("bookingId", "appointmentDate", "kind", "channel") DO UPDATE
             SET status = 'pending', attempts = 0,
                 "nextAttemptAt" = EXCLUDED."scheduledFor", "claimedAt" = NULL,
                 "sentAt" = NULL, "lastError" = NULL, "updatedAt" = NOW()
             WHERE "AppointmentReminderDelivery".status <> 'sent';
           END IF;
         ELSIF NEW.status = 'confirmed' THEN
           IF OLD.status IS DISTINCT FROM 'confirmed'
              OR OLD.date IS DISTINCT FROM NEW.date THEN
             IF OLD.status = 'confirmed' AND OLD.date IS DISTINCT FROM NEW.date THEN
               UPDATE "AppointmentReminderDelivery"
               SET status = 'skipped', "lastError" = 'Appointment rescheduled',
                   "updatedAt" = NOW()
               WHERE "bookingId" = NEW.id
                 AND "status" IN ('pending', 'sending', 'failed');
             END IF;

             INSERT INTO "AppointmentReminderDelivery"
               ("bookingId", "appointmentDate", "kind", "channel", "scheduledFor",
                "status", "attempts", "nextAttemptAt", "createdAt", "updatedAt")
             SELECT NEW.id, NEW.date, reminder.kind, channel.channel,
                    NEW.date - reminder.reminder_offset, 'pending', 0,
                    NEW.date - reminder.reminder_offset, NOW(), NOW()
             FROM (VALUES
               ('48h', INTERVAL '48 hours'),
               ('24h', INTERVAL '24 hours')
             ) AS reminder(kind, reminder_offset)
             CROSS JOIN (VALUES ('push'), ('email')) AS channel(channel)
             ON CONFLICT ("bookingId", "appointmentDate", "kind", "channel") DO UPDATE
             SET status = 'pending', attempts = 0,
                 "nextAttemptAt" = EXCLUDED."scheduledFor", "claimedAt" = NULL,
                 "sentAt" = NULL, "lastError" = NULL, "updatedAt" = NOW()
             WHERE "AppointmentReminderDelivery".status <> 'sent';
           END IF;
         ELSE
           UPDATE "AppointmentReminderDelivery"
           SET status = 'skipped', "lastError" = 'Appointment is no longer confirmed',
               "updatedAt" = NOW()
           WHERE "bookingId" = NEW.id
             AND "status" IN ('pending', 'sending', 'failed');
         END IF;
         RETURN NEW;
       END;
       $$`,
      `DROP TRIGGER IF EXISTS "booking_refresh_appointment_reminders" ON "Booking"`,
      `CREATE TRIGGER "booking_refresh_appointment_reminders"
       AFTER INSERT OR UPDATE OF status, date ON "Booking"
       FOR EACH ROW EXECUTE FUNCTION "beautcia_refresh_booking_reminders"()`,
      `CREATE OR REPLACE FUNCTION "beautcia_enqueue_recurring_booking"()
       RETURNS trigger
       LANGUAGE plpgsql
       AS $$
       BEGIN
         IF NEW."recurringRequestId" IS NULL
            AND (
              NEW."isRecurring" IS NOT TRUE
              OR NEW.status NOT IN ('confirmed', 'completed', 'paid')
              OR (NEW."recurrenceEndDate" IS NOT NULL
                  AND NEW."recurrenceEndDate" <= NOW())
            ) THEN
           DELETE FROM "RecurringGenerationQueue"
           WHERE "originalBookingId" = NEW.id;
           RETURN NEW;
         END IF;

         IF NEW."recurringRequestId" IS NULL
            AND NEW."isRecurring" IS TRUE
            AND NEW.status IN ('confirmed', 'completed', 'paid') THEN
           IF TG_OP = 'INSERT'
              OR OLD.status NOT IN ('confirmed', 'completed', 'paid')
              OR OLD."isRecurring" IS NOT TRUE
              OR OLD."recurrenceEndDate" IS DISTINCT FROM NEW."recurrenceEndDate"
              OR OLD."recurrenceInterval" IS DISTINCT FROM NEW."recurrenceInterval"
              OR OLD."recurrencePattern" IS DISTINCT FROM NEW."recurrencePattern" THEN
             INSERT INTO "RecurringGenerationQueue"
               ("originalBookingId", "lastScheduledDate", "readyAt", "status",
                "attempts", "createdAt", "updatedAt")
             VALUES (NEW.id, NEW.date, NOW(), 'pending', 0, NOW(), NOW())
             ON CONFLICT ("originalBookingId") DO UPDATE
             SET "lastScheduledDate" = GREATEST(
                   "RecurringGenerationQueue"."lastScheduledDate", NEW.date),
                 "readyAt" = NOW(), status = 'pending', "claimedAt" = NULL,
                 "lastError" = NULL, "updatedAt" = NOW();
           END IF;
         END IF;
         RETURN NEW;
       END;
       $$`,
      `DROP TRIGGER IF EXISTS "booking_enqueue_recurring_generation" ON "Booking"`,
      `CREATE TRIGGER "booking_enqueue_recurring_generation"
       AFTER INSERT OR UPDATE OF status, "isRecurring", "recurrenceEndDate",
         "recurrenceInterval", "recurrencePattern" ON "Booking"
       FOR EACH ROW EXECUTE FUNCTION "beautcia_enqueue_recurring_booking"()`,
      `CREATE OR REPLACE FUNCTION "beautcia_enqueue_recurring_request"()
       RETURNS trigger
       LANGUAGE plpgsql
       AS $$
       BEGIN
         IF NEW."originalBookingId" IS NOT NULL
            AND NEW.status IN ('paid', 'skipped', 'expired')
            AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status)
            AND EXISTS (
              SELECT 1 FROM "Booking" series
              WHERE series.id = NEW."originalBookingId"
                AND series."recurringRequestId" IS NULL
                AND series."isRecurring" IS TRUE
                AND series.status IN ('confirmed', 'completed', 'paid')
                AND (series."recurrenceEndDate" IS NULL
                     OR series."recurrenceEndDate" > NOW())
            ) THEN
           INSERT INTO "RecurringGenerationQueue"
             ("originalBookingId", "lastScheduledDate", "readyAt", "status",
              "attempts", "createdAt", "updatedAt")
           VALUES (NEW."originalBookingId", NEW."scheduledDate", NOW(), 'pending',
                   0, NOW(), NOW())
           ON CONFLICT ("originalBookingId") DO UPDATE
           SET "lastScheduledDate" = GREATEST(
                 "RecurringGenerationQueue"."lastScheduledDate", NEW."scheduledDate"),
               "readyAt" = NOW(), status = 'pending', "claimedAt" = NULL,
               "lastError" = NULL, "updatedAt" = NOW();
         END IF;
         RETURN NEW;
       END;
       $$`,
      `DROP TRIGGER IF EXISTS "recurring_request_enqueue_generation"
         ON "RecurringAppointmentRequest"`,
      `CREATE TRIGGER "recurring_request_enqueue_generation"
       AFTER INSERT OR UPDATE OF status ON "RecurringAppointmentRequest"
       FOR EACH ROW EXECUTE FUNCTION "beautcia_enqueue_recurring_request"()`,
      `CREATE OR REPLACE FUNCTION "beautcia_confirm_recurring_request"()
       RETURNS trigger
       LANGUAGE plpgsql
       AS $$
       BEGIN
         IF NEW."recurringRequestId" IS NOT NULL AND NEW.status = 'confirmed' THEN
           UPDATE "RecurringAppointmentRequest"
           SET status = 'confirmed', "updatedAt" = NOW()
           WHERE id = NEW."recurringRequestId" AND status = 'paid';
         END IF;
         RETURN NEW;
       END;
       $$`,
      `DROP TRIGGER IF EXISTS "booking_confirm_recurring_request" ON "Booking"`,
      `CREATE TRIGGER "booking_confirm_recurring_request"
       AFTER INSERT OR UPDATE OF status ON "Booking"
       FOR EACH ROW EXECUTE FUNCTION "beautcia_confirm_recurring_request"()`,
    ];
    for (const sql of [...recurringSchemaStatements, ...recurringTriggerStatements]) {
      await databaseService.query(sql);
    }
    console.log('Recurring appointment and reminder schema ensured');
  } catch (err) {
    console.warn('Could not ensure recurring appointment schema:', err);
  }

  // Ensure NotificationLog table exists with columns required by NotificationsService
  try {
    const databaseService = app.get(DatabaseService);
    await databaseService.query(`
      CREATE TABLE IF NOT EXISTS "NotificationLog" (
        "id" TEXT NOT NULL DEFAULT ('notif_'::text || gen_random_uuid()),
        "recipientId" TEXT,
        "recipientName" TEXT,
        "recipientEmail" TEXT,
        "type" TEXT,
        "title" TEXT,
        "body" TEXT,
        "targetScope" TEXT,
        "targetRole" TEXT,
        "sentById" TEXT,
        "sentByName" TEXT,
        "sentByEmail" TEXT,
        "status" TEXT,
        "errorMessage" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "NotificationLog_pkey" PRIMARY KEY ("id")
      )
    `);

    const alterStatements = [
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "recipientId" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "recipientName" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "recipientEmail" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "type" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "title" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "body" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "targetScope" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "targetRole" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "sentById" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "sentByName" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "sentByEmail" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "status" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "errorMessage" TEXT`,
      `ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP`,
    ];
    for (const sql of alterStatements) {
      await databaseService.query(sql);
    }

    // Repair legacy databases where this foreign key was attached to BlogPost
    // instead of User, then backfill only recipient IDs that still exist.
    await databaseService.query(`
      DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'NotificationLog' AND column_name = 'userId'
        ) THEN
          EXECUTE 'ALTER TABLE "NotificationLog" ALTER COLUMN "userId" DROP NOT NULL';

          IF EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'NotificationLog_userId_fkey'
              AND conrelid = '"NotificationLog"'::regclass
              AND confrelid <> '"User"'::regclass
          ) THEN
            EXECUTE 'ALTER TABLE "NotificationLog" DROP CONSTRAINT "NotificationLog_userId_fkey"';
          END IF;

          UPDATE "NotificationLog" AS nl
          SET "userId" = NULL
          WHERE nl."userId" IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM "User" AS u WHERE u.id = nl."userId"
            );

          UPDATE "NotificationLog" AS nl
          SET "userId" = COALESCE(nl."userId", u.id),
              "recipientId" = COALESCE(nl."recipientId", nl."userId")
          FROM "User" AS u
          WHERE u.id = COALESCE(nl."recipientId", nl."userId")
            AND (nl."userId" IS NULL OR nl."recipientId" IS NULL);

          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'NotificationLog_userId_fkey'
              AND conrelid = '"NotificationLog"'::regclass
              AND confrelid = '"User"'::regclass
          ) THEN
            EXECUTE 'ALTER TABLE "NotificationLog"
              ADD CONSTRAINT "NotificationLog_userId_fkey"
              FOREIGN KEY ("userId") REFERENCES "User"(id)
              ON DELETE SET NULL ON UPDATE CASCADE';
          END IF;
        END IF;
      END $$;
    `);
    console.log('NotificationLog table/columns ensured');
  } catch (err) {
    console.warn('Could not ensure NotificationLog table/columns:', err);
  }

  // Ensure ScheduledNotification table exists (used by admin schedules/cron)
  try {
    const databaseService = app.get(DatabaseService);
    await databaseService.query(`
      CREATE TABLE IF NOT EXISTS "ScheduledNotification" (
        "id" TEXT NOT NULL DEFAULT ('sched_'::text || gen_random_uuid()),
        "title" TEXT NOT NULL,
        "body" TEXT NOT NULL,
        "channels" TEXT NOT NULL DEFAULT 'push',
        "targetType" TEXT NOT NULL DEFAULT 'all',
        "targetRole" TEXT,
        "targetUsers" JSONB,
        "recurrence" TEXT NOT NULL DEFAULT 'once',
        "nextRunAt" TIMESTAMP(3) NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'active',
        "createdById" TEXT,
        "createdByName" TEXT,
        "createdByEmail" TEXT,
        "lastRunAt" TIMESTAMP(3),
        "lastRunStatus" TEXT,
        "runCount" INTEGER NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "ScheduledNotification_pkey" PRIMARY KEY ("id")
      )
    `);
    await databaseService.query(`
      CREATE INDEX IF NOT EXISTS "ScheduledNotification_status_nextRunAt_idx"
        ON "ScheduledNotification"("status", "nextRunAt")
    `);
    console.log('ScheduledNotification table ensured');
  } catch (err) {
    console.warn('Could not ensure ScheduledNotification table:', err);
  }

  const port = process.env.PORT ?? 3001;
  // Bind to 0.0.0.0 so devices on the same LAN can reach the server (required for Expo Go on a physical device)
  const host = process.env.HOST ?? '0.0.0.0';
  await app.listen(port, host as any);
  console.log(`Server listening on http://${host}:${port}`);
}

// Only bootstrap the server if not running on Vercel
if (!process.env.VERCEL) {
  bootstrap();
}

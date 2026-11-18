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
  if (/^https?:\/\/192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(origin)) return true;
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
      console.warn('Audit log interceptor not registered:', (err as Error).message);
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
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization, X-Requested-With');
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
    console.warn('Audit log interceptor not registered:', (err as Error).message);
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

  // Ensure RecurringAppointmentRequest table exists
  try {
    const databaseService = app.get(DatabaseService);
    await databaseService.query(`
      CREATE TABLE IF NOT EXISTS "RecurringAppointmentRequest" (
        "id" TEXT NOT NULL DEFAULT ('rar_'::text || uuid_generate_v4()),
        "businessId" TEXT NOT NULL,
        "serviceId" TEXT NOT NULL,
        "clientId" TEXT NOT NULL,
        "scheduledDate" TIMESTAMP(3) NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'pending',
        "paymentMethod" TEXT,
        "originalBookingId" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "RecurringAppointmentRequest_pkey" PRIMARY KEY ("id")
      );
    `);
    console.log('RecurringAppointmentRequest table ensured');
  } catch (err) {
    console.warn('Could not ensure RecurringAppointmentRequest table:', err);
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

    await databaseService.query(`
      DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'NotificationLog' AND column_name = 'userId'
        ) THEN
          EXECUTE 'ALTER TABLE "NotificationLog" ALTER COLUMN "userId" DROP NOT NULL';
          UPDATE "NotificationLog"
          SET "userId" = COALESCE("userId", "recipientId"),
              "recipientId" = COALESCE("recipientId", "userId")
          WHERE "userId" IS NULL OR "recipientId" IS NULL;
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

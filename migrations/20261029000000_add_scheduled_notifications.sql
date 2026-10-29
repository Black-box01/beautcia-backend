-- ============================================
-- SCHEDULED / RECURRING NOTIFICATIONS
-- Admin-created push/email notifications that fire automatically
-- (one-time or daily/weekly/monthly) via POST /cron/scheduled-notifications
-- IMPORTANT: every camelCase column is quoted — an unquoted definition
-- creates lowercase drift (see NotificationLog "targetScope" incident).
-- ============================================

CREATE TABLE IF NOT EXISTS "ScheduledNotification" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "channels" TEXT NOT NULL DEFAULT 'push',        -- 'push' | 'email' | 'both'
  "targetType" TEXT NOT NULL,                     -- 'all' | 'role' | 'specific' | 'unverified'
  "targetRole" TEXT,                              -- 'client' | 'business' when targetType='role'
  "targetUsers" JSONB,                            -- string[] of user ids when targetType='specific'
  "recurrence" TEXT NOT NULL DEFAULT 'once',      -- 'once' | 'daily' | 'weekly' | 'monthly'
  "nextRunAt" TIMESTAMPTZ NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',        -- 'active' | 'paused' | 'completed' | 'cancelled'
  "lastRunAt" TIMESTAMPTZ,
  "lastRunStatus" TEXT,
  "runCount" INTEGER NOT NULL DEFAULT 0,
  "createdById" TEXT,
  "createdByName" TEXT,
  "createdByEmail" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Due-scan index for the cron processor
CREATE INDEX IF NOT EXISTS "idx_scheduled_notification_due"
  ON "ScheduledNotification"("status", "nextRunAt");

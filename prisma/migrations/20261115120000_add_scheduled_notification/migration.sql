-- Create ScheduledNotification table for admin scheduled/recurring notifications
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
);

CREATE INDEX IF NOT EXISTS "ScheduledNotification_status_nextRunAt_idx"
  ON "ScheduledNotification"("status", "nextRunAt");

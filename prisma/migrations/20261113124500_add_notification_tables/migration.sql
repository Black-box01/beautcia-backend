-- Create/align NotificationLog table (service uses type/target/sender columns)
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
);

ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "recipientId" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "recipientName" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "recipientEmail" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "type" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "body" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "targetScope" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "targetRole" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "sentById" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "sentByName" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "sentByEmail" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "status" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "errorMessage" TEXT;
ALTER TABLE "NotificationLog" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS "NotificationLog_recipientId_idx" ON "NotificationLog"("recipientId");
CREATE INDEX IF NOT EXISTS "NotificationLog_status_idx" ON "NotificationLog"("status");
CREATE INDEX IF NOT EXISTS "NotificationLog_createdAt_idx" ON "NotificationLog"("createdAt");
CREATE INDEX IF NOT EXISTS "NotificationLog_type_idx" ON "NotificationLog"("type");
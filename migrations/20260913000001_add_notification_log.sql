-- NotificationLog: records every admin-sent notification (push & email)
CREATE TABLE IF NOT EXISTS "NotificationLog" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "recipientId" TEXT,
  "recipientName" TEXT,
  "recipientEmail" TEXT,
  type TEXT NOT NULL,            -- 'push' or 'email'
  title TEXT,                    -- push title or email subject
  body TEXT,                     -- notification message body
  targetScope TEXT,              -- 'all', 'role', 'specific', 'unverified'
  "targetRole" TEXT,             -- role if targeted by role
  "sentById" TEXT,               -- admin user id who sent it
  "sentByName" TEXT,             -- admin name for display
  "sentByEmail" TEXT,            -- admin email for display
  status TEXT DEFAULT 'success', -- 'success' or 'error'
  "errorMessage" TEXT,           -- error details if failed
  "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index for fast history queries (newest first)
CREATE INDEX IF NOT EXISTS "idx_notification_log_created_at" ON "NotificationLog"("createdAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_notification_log_type" ON "NotificationLog"(type);
CREATE INDEX IF NOT EXISTS "idx_notification_log_recipient_email" ON "NotificationLog"("recipientEmail");

-- AuditLog: records all admin user actions across the dashboard
CREATE TABLE IF NOT EXISTS "AuditLog" (
  id            TEXT PRIMARY KEY DEFAULT ('audit_' || uuid_generate_v4()),
  "userId"      TEXT,
  "userEmail"   TEXT,
  "userName"    TEXT,
  action        TEXT NOT NULL,
  entity        TEXT,
  "entityId"    TEXT,
  description   TEXT NOT NULL,
  details       JSONB DEFAULT '{}',
  "ipAddress"   TEXT,
  "userAgent"   TEXT,
  "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "AuditLog_action_idx" ON "AuditLog"(action);
CREATE INDEX IF NOT EXISTS "AuditLog_entity_idx" ON "AuditLog"(entity);
CREATE INDEX IF NOT EXISTS "AuditLog_userId_idx" ON "AuditLog"("userId");
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt" DESC);
CREATE INDEX IF NOT EXISTS "AuditLog_userEmail_idx" ON "AuditLog"("userEmail");
CREATE INDEX IF NOT EXISTS "AuditLog_action_entity_idx" ON "AuditLog"(action, entity);
CREATE INDEX IF NOT EXISTS "AuditLog_user_created_idx" ON "AuditLog"("userId", "createdAt" DESC);

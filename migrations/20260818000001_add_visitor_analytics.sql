-- Migration: Add visitor analytics tables for website tracking
-- Date: 2026-08-18
-- Description: Creates WebsiteVisitor and VisitorEvent tables to track
--              visitor sessions, page views, clicks, and lead capture
--              across all 3 websites (main_website, vendor_landing, customer_landing).

-- =============================================
-- 1. WebsiteVisitor — tracks every visitor session
-- =============================================
CREATE TABLE IF NOT EXISTS "WebsiteVisitor" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "siteId" TEXT NOT NULL DEFAULT 'main_website',
  "sessionId" TEXT NOT NULL,
  "fingerprint" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "referrer" TEXT,
  "utmSource" TEXT,
  "utmMedium" TEXT,
  "utmCampaign" TEXT,
  "landingPage" TEXT,
  "email" TEXT,
  "contact" TEXT,
  "deviceType" TEXT,
  "browser" TEXT,
  "os" TEXT,
  "country" TEXT,
  "city" TEXT,
  "entryAt" TIMESTAMPTZ DEFAULT NOW(),
  "lastActiveAt" TIMESTAMPTZ DEFAULT NOW(),
  "exitAt" TIMESTAMPTZ,
  "pageViews" INT DEFAULT 0,
  "clicks" INT DEFAULT 0,
  "duration" INT DEFAULT 0,
  "metadata" JSONB DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS "idx_visitor_site" ON "WebsiteVisitor"("siteId");
CREATE INDEX IF NOT EXISTS "idx_visitor_session" ON "WebsiteVisitor"("sessionId");
CREATE INDEX IF NOT EXISTS "idx_visitor_active" ON "WebsiteVisitor"("lastActiveAt");
CREATE INDEX IF NOT EXISTS "idx_visitor_email" ON "WebsiteVisitor"("email") WHERE "email" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_visitor_entry" ON "WebsiteVisitor"("entryAt" DESC);

-- =============================================
-- 2. VisitorEvent — tracks individual page views and clicks
-- =============================================
CREATE TABLE IF NOT EXISTS "VisitorEvent" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "siteId" TEXT NOT NULL DEFAULT 'main_website',
  "sessionId" TEXT NOT NULL,
  "visitorId" UUID,
  "eventType" TEXT NOT NULL,
  "pagePath" TEXT,
  "pageTitle" TEXT,
  "elementId" TEXT,
  "elementText" TEXT,
  "elementSelector" TEXT,
  "metadata" JSONB DEFAULT '{}',
  "createdAt" TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_event_site" ON "VisitorEvent"("siteId");
CREATE INDEX IF NOT EXISTS "idx_event_session" ON "VisitorEvent"("sessionId");
CREATE INDEX IF NOT EXISTS "idx_event_type" ON "VisitorEvent"("eventType");
CREATE INDEX IF NOT EXISTS "idx_event_created" ON "VisitorEvent"("createdAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_event_visitor" ON "VisitorEvent"("visitorId");

-- =============================================
-- Verify tables were created
-- =============================================
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('WebsiteVisitor', 'VisitorEvent')
ORDER BY table_name;

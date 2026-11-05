-- Migration: Add social media attribution tables (X/Twitter iOS first)
-- Date: 2026-11-03
-- Description: Creates SocialAttribution, BusinessSocialAccount, CampaignMetricDaily,
--              SocialConversionOutbox and SocialOAuthState tables to track users
--              acquired through social media ads (twclid / UTM / AdServices token),
--              store linked social accounts (X OAuth), cache daily campaign metrics
--              from the X Ads Insights API, queue server-side conversion events for
--              the X Ads Conversions API, and persist PKCE OAuth state across
--              serverless invocations.

-- =============================================
-- 1. SocialAttribution — one row per user per acquisition source
-- =============================================
CREATE TABLE IF NOT EXISTS "SocialAttribution" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  source TEXT NOT NULL,                     -- 'x' now; 'meta', 'tiktok', 'google' later
  "twclid" TEXT,
  "utmSource" TEXT,
  "utmMedium" TEXT,
  "utmCampaign" TEXT,
  "utmContent" TEXT,
  "landingUrl" TEXT,
  "installId" TEXT,
  "adServicesToken" TEXT,
  platform TEXT,                            -- 'ios' | 'android' | 'web'
  "matchedAds" BOOLEAN DEFAULT FALSE,
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_social_attribution_user_source UNIQUE ("userId", source)
);

CREATE INDEX IF NOT EXISTS "idx_social_attr_source" ON "SocialAttribution"("source");
CREATE INDEX IF NOT EXISTS "idx_social_attr_campaign" ON "SocialAttribution"("utmCampaign");
CREATE INDEX IF NOT EXISTS "idx_social_attr_created" ON "SocialAttribution"("createdAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_social_attr_twclid" ON "SocialAttribution"("twclid") WHERE "twclid" IS NOT NULL;

-- =============================================
-- 2. BusinessSocialAccount — linked social media accounts (OAuth tokens)
-- =============================================
CREATE TABLE IF NOT EXISTS "BusinessSocialAccount" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "businessId" UUID,
  provider TEXT NOT NULL,                   -- 'x' now; others later
  "providerAccountId" TEXT NOT NULL,
  "accountName" TEXT,
  "accessToken" TEXT,
  "refreshToken" TEXT,
  "expiresAt" TIMESTAMPTZ,
  "adsAccountId" TEXT,
  status TEXT NOT NULL DEFAULT 'connected', -- 'connected' | 'revoked'
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_social_account_provider UNIQUE ("provider", "providerAccountId")
);

CREATE INDEX IF NOT EXISTS "idx_social_account_provider" ON "BusinessSocialAccount"("provider", "status");

-- =============================================
-- 3. CampaignMetricDaily — lazy-refreshed cache of X Ads Insights
-- =============================================
CREATE TABLE IF NOT EXISTS "CampaignMetricDaily" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "accountId" UUID REFERENCES "BusinessSocialAccount"(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  "campaignId" TEXT NOT NULL,
  "campaignName" TEXT,
  impressions BIGINT DEFAULT 0,
  clicks BIGINT DEFAULT 0,
  spend NUMERIC(12,2) DEFAULT 0,
  conversions INT DEFAULT 0,
  "ctr" NUMERIC(6,4) DEFAULT 0,
  "updatedAt" TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_campaign_metric UNIQUE ("accountId", date, "campaignId")
);

CREATE INDEX IF NOT EXISTS "idx_campaign_metric_date" ON "CampaignMetricDaily"("date" DESC);

-- =============================================
-- 4. SocialConversionOutbox — queued conversion events for X (retry-safe)
-- =============================================
CREATE TABLE IF NOT EXISTS "SocialConversionOutbox" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payload JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',   -- 'pending' | 'sent' | 'failed'
  "attempts" INT NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  "processedAt" TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS "idx_outbox_status" ON "SocialConversionOutbox"("status", "createdAt" DESC);

-- =============================================
-- 5. SocialOAuthState — PKCE verifier + CSRF state, survives serverless cold starts
-- =============================================
CREATE TABLE IF NOT EXISTS "SocialOAuthState" (
  state TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  "redirectUri" TEXT,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "createdAt" TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_oauth_state_expiry" ON "SocialOAuthState"("expiresAt");

-- =============================================
-- Verify tables were created
-- =============================================
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('SocialAttribution', 'BusinessSocialAccount', 'CampaignMetricDaily', 'SocialConversionOutbox', 'SocialOAuthState')
ORDER BY table_name;

-- Migration: Add siteId to all CMS tables for multi-site content separation
-- Date: 2026-08-14
-- Description: Adds "siteId" column to BlogPost, FAQ, Testimonial, SiteSetting, ContentItem
--              to support per-website content management from the admin dashboard.

-- =============================================
-- 1. BlogPost — Add siteId
-- =============================================
ALTER TABLE "BlogPost"
ADD COLUMN IF NOT EXISTS "siteId" TEXT NOT NULL DEFAULT 'main_website';

CREATE INDEX IF NOT EXISTS "idx_blogpost_site_id" ON "BlogPost"("siteId");

-- =============================================
-- 2. FAQ — Add siteId
-- =============================================
ALTER TABLE "FAQ"
ADD COLUMN IF NOT EXISTS "siteId" TEXT NOT NULL DEFAULT 'main_website';

CREATE INDEX IF NOT EXISTS "idx_faq_site_id" ON "FAQ"("siteId");

-- =============================================
-- 3. Testimonial — Add siteId
-- =============================================
ALTER TABLE "Testimonial"
ADD COLUMN IF NOT EXISTS "siteId" TEXT NOT NULL DEFAULT 'main_website';

CREATE INDEX IF NOT EXISTS "idx_testimonial_site_id" ON "Testimonial"("siteId");

-- =============================================
-- 4. SiteSetting — Add siteId, update unique constraint
-- =============================================
ALTER TABLE "SiteSetting"
ADD COLUMN IF NOT EXISTS "siteId" TEXT NOT NULL DEFAULT 'main_website';

-- Drop old unique index and create new composite one including siteId
DROP INDEX IF EXISTS "idx_sitesetting_group_key";
CREATE UNIQUE INDEX IF NOT EXISTS "idx_sitesetting_site_group_key" ON "SiteSetting"("siteId", "group", "key");
CREATE INDEX IF NOT EXISTS "idx_sitesetting_site_id" ON "SiteSetting"("siteId");

-- =============================================
-- 5. ContentItem — Add siteId, update composite index
-- =============================================
ALTER TABLE "ContentItem"
ADD COLUMN IF NOT EXISTS "siteId" TEXT NOT NULL DEFAULT 'main_website';

-- Drop old index and create new one including siteId
DROP INDEX IF EXISTS "idx_contentitem_section_order";
CREATE INDEX IF NOT EXISTS "idx_contentitem_site_section_order" ON "ContentItem"("siteId", section, "order");
CREATE INDEX IF NOT EXISTS "idx_contentitem_site_id" ON "ContentItem"("siteId");

-- =============================================
-- Verify all columns were added
-- =============================================
SELECT table_name, column_name, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('BlogPost', 'FAQ', 'Testimonial', 'SiteSetting', 'ContentItem')
  AND column_name = 'siteId'
ORDER BY table_name;

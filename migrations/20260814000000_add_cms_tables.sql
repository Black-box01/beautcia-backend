-- Migration: Add CMS Tables for Website Content Management
-- Date: 2026-08-14
-- Description: Creates BlogPost, FAQ, Testimonial, SiteSetting, and ContentItem tables
--              for the admin dashboard Website CMS feature.

-- =============================================
-- 1. BlogPost Table
-- =============================================
CREATE TABLE IF NOT EXISTS "BlogPost" (
    "id" TEXT NOT NULL DEFAULT ('blog_' || gen_random_uuid()),
    "slug" TEXT NOT NULL UNIQUE,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "image" TEXT,
    "author" TEXT NOT NULL DEFAULT 'Beautcia',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlogPost_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "idx_blogpost_slug" ON "BlogPost"("slug");
CREATE INDEX IF NOT EXISTS "idx_blogpost_status" ON "BlogPost"("status");

-- =============================================
-- 2. FAQ Table
-- =============================================
CREATE TABLE IF NOT EXISTS "FAQ" (
    "id" TEXT NOT NULL DEFAULT ('faq_' || gen_random_uuid()),
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FAQ_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_faq_order" ON "FAQ"("order");
CREATE INDEX IF NOT EXISTS "idx_faq_is_active" ON "FAQ"("isActive");

-- =============================================
-- 3. Testimonial Table
-- =============================================
CREATE TABLE IF NOT EXISTS "Testimonial" (
    "id" TEXT NOT NULL DEFAULT ('test_' || gen_random_uuid()),
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "avatar" TEXT,
    "rating" INTEGER NOT NULL DEFAULT 5,
    "quote" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Testimonial_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_testimonial_order" ON "Testimonial"("order");
CREATE INDEX IF NOT EXISTS "idx_testimonial_is_active" ON "Testimonial"("isActive");

-- =============================================
-- 4. SiteSetting Table (key-value store for global content)
-- =============================================
CREATE TABLE IF NOT EXISTS "SiteSetting" (
    "id" TEXT NOT NULL DEFAULT ('setting_' || gen_random_uuid()),
    "group" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT,
    "label" TEXT,
    "type" TEXT NOT NULL DEFAULT 'text',
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteSetting_pkey" PRIMARY KEY ("id")
);

-- Unique constraint on (group, key) to prevent duplicate settings
CREATE UNIQUE INDEX IF NOT EXISTS "idx_sitesetting_group_key" ON "SiteSetting"("group", "key");
CREATE INDEX IF NOT EXISTS "idx_sitesetting_group" ON "SiteSetting"("group");

-- =============================================
-- 5. ContentItem Table (structured items with ordering)
-- =============================================
CREATE TABLE IF NOT EXISTS "ContentItem" (
    "id" TEXT NOT NULL DEFAULT ('content_' || gen_random_uuid()),
    "section" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "data" JSONB NOT NULL DEFAULT '{}',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_contentitem_section_order" ON "ContentItem"("section", "order");
CREATE INDEX IF NOT EXISTS "idx_contentitem_is_active" ON "ContentItem"("isActive");

-- =============================================
-- Verify all tables were created
-- =============================================
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('BlogPost', 'FAQ', 'Testimonial', 'SiteSetting', 'ContentItem')
ORDER BY table_name;

-- Create BlogContentBlock table
CREATE TABLE "BlogContentBlock" (
    "id" TEXT NOT NULL DEFAULT ('blk_'::text || uuid_generate_v4()),
    "postId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "content" JSON,
    "meta" JSON,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlogContentBlock_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogContentBlock_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "BlogContentBlock_postId_idx" ON "BlogContentBlock"("postId");
CREATE INDEX "BlogContentBlock_postId_order_idx" ON "BlogContentBlock"("postId", "order");

-- Create BlogSeoMeta table
CREATE TABLE "BlogSeoMeta" (
    "id" TEXT NOT NULL DEFAULT ('seo_'::text || uuid_generate_v4()),
    "postId" TEXT NOT NULL,
    "metaTitle" TEXT,
    "metaDescription" TEXT,
    "ogTitle" TEXT,
    "ogDescription" TEXT,
    "ogImage" TEXT,
    "twitterCard" TEXT NOT NULL DEFAULT 'summary_large_image',
    "canonicalUrl" TEXT,
    "noIndex" BOOLEAN NOT NULL DEFAULT false,
    "noFollow" BOOLEAN NOT NULL DEFAULT false,
    "schemaType" TEXT NOT NULL DEFAULT 'BlogPosting',
    "customJsonLd" JSON,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlogSeoMeta_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogSeoMeta_postId_key" UNIQUE ("postId"),
    CONSTRAINT "BlogSeoMeta_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Create BlogMedia table
CREATE TABLE "BlogMedia" (
    "id" TEXT NOT NULL DEFAULT ('med_'::text || uuid_generate_v4()),
    "url" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "altText" TEXT,
    "caption" TEXT,
    "cloudinaryPublicId" TEXT,
    "uploadedBy" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlogMedia_pkey" PRIMARY KEY ("id")
);

-- Create BlogCategory table
CREATE TABLE "BlogCategory" (
    "id" TEXT NOT NULL DEFAULT ('cat_'::text || uuid_generate_v4()),
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "siteId" TEXT NOT NULL DEFAULT 'main_website',
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlogCategory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogCategory_slug_key" UNIQUE ("slug")
);

CREATE INDEX "BlogCategory_siteId_idx" ON "BlogCategory"("siteId");

-- Create BlogTag table
CREATE TABLE "BlogTag" (
    "id" TEXT NOT NULL DEFAULT ('tag_'::text || uuid_generate_v4()),
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "siteId" TEXT NOT NULL DEFAULT 'main_website',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlogTag_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogTag_slug_key" UNIQUE ("slug")
);

CREATE INDEX "BlogTag_siteId_idx" ON "BlogTag"("siteId");

-- Create BlogVersion table
CREATE TABLE "BlogVersion" (
    "id" TEXT NOT NULL DEFAULT ('ver_'::text || uuid_generate_v4()),
    "postId" TEXT NOT NULL,
    "versionNo" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "blocks" JSON,
    "seoMeta" JSON,
    "status" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlogVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogVersion_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "BlogVersion_postId_idx" ON "BlogVersion"("postId");
CREATE INDEX "BlogVersion_postId_versionNo_idx" ON "BlogVersion"("postId", "versionNo");

-- Create BlogPostCategory join table
CREATE TABLE "BlogPostCategory" (
    "id" TEXT NOT NULL DEFAULT ('bpc_'::text || uuid_generate_v4()),
    "postId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlogPostCategory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogPostCategory_postId_categoryId_key" UNIQUE ("postId", "categoryId"),
    CONSTRAINT "BlogPostCategory_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BlogPostCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "BlogCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "BlogPostCategory_postId_idx" ON "BlogPostCategory"("postId");
CREATE INDEX "BlogPostCategory_categoryId_idx" ON "BlogPostCategory"("categoryId");

-- Create BlogPostTag join table
CREATE TABLE "BlogPostTag" (
    "id" TEXT NOT NULL DEFAULT ('bpt_'::text || uuid_generate_v4()),
    "postId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlogPostTag_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogPostTag_postId_tagId_key" UNIQUE ("postId", "tagId"),
    CONSTRAINT "BlogPostTag_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BlogPostTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "BlogTag"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "BlogPostTag_postId_idx" ON "BlogPostTag"("postId");
CREATE INDEX "BlogPostTag_tagId_idx" ON "BlogPostTag"("tagId");

-- Add relation columns to BlogPost
ALTER TABLE "BlogPost" ADD COLUMN IF NOT EXISTS "seoMetaId" TEXT;

-- Note: blocks, categories, tags, versions are handled via separate tables with foreign keys back to BlogPost
-- The BlogPost table already exists with its original columns

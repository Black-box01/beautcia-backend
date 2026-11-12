-- Allow block-based posts to omit the legacy plain-text content column
ALTER TABLE "BlogPost" ALTER COLUMN "content" DROP NOT NULL;

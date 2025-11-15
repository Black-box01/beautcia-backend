-- Add new columns to Service table for image and separate pricing
ALTER TABLE "Service" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;
ALTER TABLE "Service" ADD COLUMN IF NOT EXISTS "onSitePrice" DOUBLE PRECISION;
ALTER TABLE "Service" ADD COLUMN IF NOT EXISTS "homeServicePrice" DOUBLE PRECISION;
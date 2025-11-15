-- Add location fields to Business table
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "city" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "state" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "zipCode" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "serviceAreas" TEXT;
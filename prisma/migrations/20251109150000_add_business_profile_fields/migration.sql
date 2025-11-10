-- Add new columns to Business table for service location, proof of identification, work days and work hours
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "serviceLocation" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "idType" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "idFrontUrl" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "idBackUrl" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "workDays" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "workHours" TEXT;
-- Add bank details columns to Business table
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "accountName" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "accountNumber" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "bankName" TEXT;
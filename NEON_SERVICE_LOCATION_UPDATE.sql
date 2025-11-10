-- SQL migration file to ensure serviceLocation column exists in Business table
-- This file adds the serviceLocation column if it doesn't already exist

-- Add serviceLocation column to Business table
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "serviceLocation" TEXT;

-- Example of how service location will be stored:
-- "Both", "Home Service", "In Store/Site"
-- Migration to add phoneNumber column to User table
-- This migration adds a phone number field to store user phone numbers

ALTER TABLE "User" 
ADD COLUMN IF NOT EXISTS "phoneNumber" TEXT;

-- Create index for better performance when querying by phone number
CREATE INDEX IF NOT EXISTS idx_user_phone_number ON "User"("phoneNumber");

-- Update the trigger function to include phoneNumber in updatedAt updates
DROP TRIGGER IF EXISTS update_user_updated_at ON "User";
CREATE TRIGGER update_user_updated_at 
BEFORE UPDATE ON "User" 
FOR EACH ROW 
EXECUTE FUNCTION update_updated_at_column();
-- Migration to add address column to User table
-- This migration adds an address field to store user addresses

ALTER TABLE "User" 
ADD COLUMN IF NOT EXISTS "address" TEXT;

-- Create index for better performance when querying by address
CREATE INDEX IF NOT EXISTS idx_user_address ON "User"("address");

-- Update the trigger function to include address in updatedAt updates
DROP TRIGGER IF EXISTS update_user_updated_at ON "User";
CREATE TRIGGER update_user_updated_at 
BEFORE UPDATE ON "User" 
FOR EACH ROW 
EXECUTE FUNCTION update_updated_at_column();
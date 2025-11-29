-- Migration to add serviceArea field to Business table
-- This field will store the service range in kilometers

ALTER TABLE "Business" 
ADD COLUMN "serviceArea" INTEGER DEFAULT 15;

-- Add a comment to describe the purpose of the new field
COMMENT ON COLUMN "Business"."serviceArea" IS 'Service range in kilometers for the business';
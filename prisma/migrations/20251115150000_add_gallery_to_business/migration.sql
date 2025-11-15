-- Add gallery column to Business table to store image URLs as JSON array
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "galleryImages" TEXT;
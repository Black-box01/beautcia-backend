-- Add favoriteBusinessIds column to users table
ALTER TABLE "User" ADD COLUMN "favoriteBusinessIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Add index for faster queries
CREATE INDEX "idx_user_favorite_businesses" ON "User" USING GIN ("favoriteBusinessIds");

-- Add UNIQUE constraint to ownerId column in Business table
CREATE UNIQUE INDEX "Business_ownerId_key" ON "Business"("ownerId");
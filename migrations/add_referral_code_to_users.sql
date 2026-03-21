-- AlterTable
ALTER TABLE "User" 
ADD COLUMN IF NOT EXISTS "referralCode" TEXT,
ADD COLUMN IF NOT EXISTS "referredBy" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "idx_user_referral_code" ON "User"("referralCode");

-- AddForeignKey
ALTER TABLE "User" 
ADD CONSTRAINT "User_referredBy_fkey" 
FOREIGN KEY ("referredBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

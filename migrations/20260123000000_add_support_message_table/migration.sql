-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" TEXT NOT NULL DEFAULT ('support_' || gen_random_uuid()),
    "userId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "timestamp" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
    "isRead" BOOLEAN DEFAULT false,
    "priority" TEXT DEFAULT 'normal',
    "createdAt" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_support_user" ON "SupportMessage"("userId");

-- CreateIndex
CREATE INDEX "idx_support_is_read" ON "SupportMessage"("isRead");

-- CreateIndex
CREATE INDEX "idx_support_priority" ON "SupportMessage"("priority");

-- CreateIndex
CREATE INDEX "idx_support_created_at" ON "SupportMessage"("createdAt");

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_userid_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
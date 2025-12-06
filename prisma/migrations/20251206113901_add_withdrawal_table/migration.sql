-- Create Withdrawal table
CREATE TABLE "Withdrawal" (
    id TEXT PRIMARY KEY DEFAULT 'withdrawal_' || uuid_generate_v4(),
    "businessId" TEXT NOT NULL,
    amount FLOAT NOT NULL,
    status TEXT DEFAULT 'pending', -- 'pending', 'approved', 'declined'
    "accountName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY ("businessId") REFERENCES "Business"(id) ON DELETE CASCADE
);

-- Create indexes for better performance
CREATE INDEX idx_withdrawal_business ON "Withdrawal"("businessId");
CREATE INDEX idx_withdrawal_status ON "Withdrawal"(status);
CREATE INDEX idx_withdrawal_created_at ON "Withdrawal"("createdAt");

-- Add trigger to automatically update the updatedAt timestamp
CREATE OR REPLACE FUNCTION update_withdrawal_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW."updatedAt" = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_withdrawal_updated_at 
BEFORE UPDATE ON "Withdrawal" 
FOR EACH ROW 
EXECUTE FUNCTION update_withdrawal_updated_at_column();
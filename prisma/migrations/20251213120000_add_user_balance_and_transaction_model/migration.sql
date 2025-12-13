-- Create Transaction table
CREATE TABLE IF NOT EXISTS "Transaction" (
    id TEXT PRIMARY KEY DEFAULT 'transaction_' || uuid_generate_v4(),
    "userId" TEXT NOT NULL,
    amount FLOAT NOT NULL,
    type TEXT NOT NULL, -- 'credit' or 'debit'
    status TEXT DEFAULT 'completed', -- 'pending', 'completed', 'failed'
    description TEXT,
    "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY ("userId") REFERENCES "User"(id) ON DELETE CASCADE
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_transaction_user ON "Transaction"("userId");
CREATE INDEX IF NOT EXISTS idx_transaction_type ON "Transaction"(type);
CREATE INDEX IF NOT EXISTS idx_transaction_status ON "Transaction"(status);
CREATE INDEX IF NOT EXISTS idx_transaction_created_at ON "Transaction"("createdAt");

-- Add trigger to automatically update the updatedAt timestamp
CREATE OR REPLACE FUNCTION update_transaction_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW."updatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_transaction_updated_at 
BEFORE UPDATE ON "Transaction" 
FOR EACH ROW 
EXECUTE FUNCTION update_transaction_updated_at_column();
#!/usr/bin/env node

/**
 * Simple script to create the Transaction table in the database
 */

const { neon } = require('@neondatabase/serverless');
const dotenv = require('dotenv');
const path = require('path');

// Load environment variables
dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function createTransactionTable() {
  try {
    console.log('Creating Transaction table...');
    
    // Connect to database
    const sql = neon(process.env.DATABASE_URL);
    
    // Create the Transaction table
    await sql(`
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
      )
    `);
    
    console.log('✅ Successfully created Transaction table');
    
    // Create indexes
    await sql('CREATE INDEX IF NOT EXISTS idx_transaction_user ON "Transaction"("userId")');
    await sql('CREATE INDEX IF NOT EXISTS idx_transaction_type ON "Transaction"(type)');
    await sql('CREATE INDEX IF NOT EXISTS idx_transaction_status ON "Transaction"(status)');
    await sql('CREATE INDEX IF NOT EXISTS idx_transaction_created_at ON "Transaction"("createdAt")');
    
    console.log('✅ Successfully created indexes');
    
  } catch (error) {
    console.error('❌ Failed to create Transaction table:');
    console.error(error.message);
    process.exit(1);
  }
}

// Run the script
if (require.main === module) {
  createTransactionTable();
}

module.exports = { createTransactionTable };
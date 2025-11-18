#!/usr/bin/env node

/**
 * Script to add balance column to User table
 * 
 * This script directly applies the SQL migration to add the balance column
 * to the User table in the database.
 */

const { neon } = require('@neondatabase/serverless');
const dotenv = require('dotenv');
const path = require('path');

// Load environment variables
dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function addUserBalanceColumn() {
  try {
    console.log('Adding balance column to User table...');
    
    // Connect to database
    const sql = neon(process.env.DATABASE_URL);
    
    // Apply the migration
    const result = await sql(`
      ALTER TABLE "User" ADD COLUMN "balance" REAL DEFAULT 0;
    `);
    
    console.log('✅ Successfully added balance column to User table');
    console.log('Result:', result);
    
  } catch (error) {
    if (error.message.includes('column "balance" named in ALTER TABLE ADD COLUMN already exists')) {
      console.log('⚠️  Balance column already exists in User table');
    } else {
      console.error('❌ Failed to add balance column to User table:');
      console.error(error.message);
      process.exit(1);
    }
  }
}

// Run the script
if (require.main === module) {
  addUserBalanceColumn();
}

module.exports = { addUserBalanceColumn };
#!/usr/bin/env node

/**
 * Script to create the Transaction table in the database
 */

const { neon } = require('@neondatabase/serverless');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');

// Load environment variables
dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function createTransactionTable() {
  try {
    console.log('Creating Transaction table...');
    
    // Read the migration SQL file
    const migrationPath = path.join(__dirname, '..', 'prisma', 'migrations', '20251213120000_add_user_balance_and_transaction_model', 'migration.sql');
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    
    // Split SQL commands more intelligently to handle multi-line commands
    const lines = migrationSql.split('\n');
    const commands = [];
    let currentCommand = '';
    
    for (const line of lines) {
      // Skip comment lines
      if (line.trim().startsWith('--')) continue;
      
      currentCommand += line + ' ';
      
      // If line ends with semicolon, it's a complete command
      if (line.trim().endsWith(';')) {
        commands.push(currentCommand.trim());
        currentCommand = '';
      }
    }
    
    // Add any remaining command
    if (currentCommand.trim().length > 0) {
      commands.push(currentCommand.trim());
    }
    
    // Connect to database
    const sql = neon(process.env.DATABASE_URL);
    
    // Execute each command separately
    for (const command of commands) {
      const trimmedCommand = command.trim();
      if (trimmedCommand.length > 0 && !trimmedCommand.startsWith('--')) {
        console.log('Executing command:', trimmedCommand.substring(0, 50) + (trimmedCommand.length > 50 ? '...' : ''));
        await sql(trimmedCommand);
      }
    }
    
    console.log('✅ Successfully created Transaction table');
    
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
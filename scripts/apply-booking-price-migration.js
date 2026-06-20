const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

async function applyMigration() {
  const databaseUrl = process.env.DATABASE_URL;
  
  if (!databaseUrl) {
    console.error('❌ DATABASE_URL environment variable not found');
    console.error('Please ensure your .env file is configured correctly');
    process.exit(1);
  }
  
  const pool = new Pool({
    connectionString: databaseUrl,
  });
  
  try {
    console.log('🚀 Applying migration: Add booking price columns...');
    console.log(`📊 Connected to database: ${databaseUrl.substring(0, 50)}...`);
    
    // Read the migration SQL file
    const migrationPath = path.join(__dirname, '../migrations/20260424000001_add_booking_price_columns.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');
    
    // Remove SQL comments and split by semicolons
    const statements = sql
      .replace(/--[^\n]*/g, '') // Remove single-line comments
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0);
    
    console.log(`📝 Found ${statements.length} SQL statements to execute`);
    
    for (const statement of statements) {
      console.log(`Executing: ${statement.substring(0, 80)}...`);
      await pool.query(statement);
      console.log('✅ Statement executed successfully');
    }
    
    console.log('');
    console.log('✅ Migration applied successfully!');
    console.log('📊 Booking table now has servicePrice, serviceHomeServicePrice, and serviceOnSitePrice columns');
    console.log('🔄 Existing bookings have been backfilled with current service prices');
    console.log('');
    console.log('🎉 You can now restart your backend and test the analytics screen!');
    
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error('Error details:', error);
    throw error;
  } finally {
    await pool.end();
  }
}

applyMigration();

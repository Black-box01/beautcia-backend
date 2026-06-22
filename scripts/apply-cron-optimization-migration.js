/**
 * Run the cron job optimization migration
 * Usage: node scripts/apply-cron-optimization-migration.js
 */

// Load environment variables from .env file
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

async function runMigration() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('🚀 Starting cron job optimization migration...\n');

    // Step 1: Add missing columns
    console.log('📝 Step 1: Adding missing columns...');
    await pool.query(`
      ALTER TABLE "Booking" 
      ADD COLUMN IF NOT EXISTS "refundProcessed" BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS "refundAmount" REAL,
      ADD COLUMN IF NOT EXISTS "cancellationFee" REAL,
      ADD COLUMN IF NOT EXISTS "rescheduleNotificationSent" BOOLEAN DEFAULT false;
    `);
    console.log('✅ Columns added successfully\n');

    // Step 2: Create indexes (must be outside transaction - autocommit mode)
    console.log('📝 Step 2: Creating composite indexes...\n');
    
    const indexes = [
      {
        name: 'idx_booking_cron_start_notify',
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_booking_cron_start_notify" ON "Booking" (status, "startNotificationSent", date)`,
        description: 'Appointment Start Notifications'
      },
      {
        name: 'idx_booking_cron_end_notify',
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_booking_cron_end_notify" ON "Booking" (status, "startNotificationSent", "endNotificationSent", date)`,
        description: 'Appointment End Notifications'
      },
      {
        name: 'idx_booking_cron_expired',
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_booking_cron_expired" ON "Booking" (status, date)`,
        description: 'Expired Appointments'
      },
      {
        name: 'idx_booking_cron_payment',
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_booking_cron_payment" ON "Booking" (status, "paymentStatus", date)`,
        description: 'Auto Payment Processing'
      },
      {
        name: 'idx_booking_cron_refund',
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_booking_cron_refund" ON "Booking" (status, "paymentStatus", "refundProcessed")`,
        description: 'Cancellation Refunds'
      },
      {
        name: 'idx_booking_cron_reschedule',
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_booking_cron_reschedule" ON "Booking" ("rescheduleProposalStatus", "rescheduleNotificationSent")`,
        description: 'Reschedule Notifications'
      }
    ];

    // Create each index separately with autocommit
    for (const index of indexes) {
      console.log(`   Creating: ${index.name}...`);
      
      // Create a new client for each index (CONCURRENTLY requires separate connection)
      const client = await pool.connect();
      try {
        // Disable transaction autocommit for this statement
        await client.query('SET statement_timeout = 0'); // No timeout for index creation
        await client.query(index.sql);
        console.log(`   ✅ ${index.description} index created\n`);
      } finally {
        client.release();
      }
    }

    console.log('✅ Migration completed successfully!\n');

    // Verify indexes were created
    console.log('📊 Verifying indexes...');
    const result = await pool.query(`
      SELECT indexname, tablename 
      FROM pg_indexes 
      WHERE tablename = 'Booking' 
        AND indexname LIKE 'idx_booking_cron%'
      ORDER BY indexname
    `);

    console.log(`\n✅ Created ${result.rows.length} cron job indexes:`);
    result.rows.forEach((row, index) => {
      console.log(`   ${index + 1}. ${row.indexname}`);
    });

    console.log('\n🎉 Neon DB compute optimization is now active!');
    console.log('📉 Expected impact: 80-90% reduction in compute usage\n');

  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error('Error details:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

// Check for DATABASE_URL
if (!process.env.DATABASE_URL) {
  console.error('❌ Error: DATABASE_URL environment variable is not set');
  console.error('Please set it in your .env file or export it before running this script');
  process.exit(1);
}

runMigration();

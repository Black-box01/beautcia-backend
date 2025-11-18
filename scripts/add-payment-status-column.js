const { Pool } = require('pg');
require('dotenv').config();

// Database connection configuration
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function addPaymentStatusColumn() {
  const client = await pool.connect();
  
  try {
    // Start transaction
    await client.query('BEGIN');
    
    // Add paymentStatus column to Booking table
    await client.query(`
      ALTER TABLE "Booking" 
      ADD COLUMN IF NOT EXISTS "paymentStatus" TEXT DEFAULT 'pending'
    `);
    
    // Add comment to explain the column values
    await client.query(`
      COMMENT ON COLUMN "Booking"."paymentStatus" IS 'Payment status: pending, paid_to_client, paid_to_business'
    `);
    
    // Commit transaction
    await client.query('COMMIT');
    
    console.log('Successfully added paymentStatus column to Booking table');
  } catch (error) {
    // Rollback transaction in case of error
    await client.query('ROLLBACK');
    console.error('Error adding paymentStatus column:', error);
    throw error;
  } finally {
    client.release();
  }
}

// Run the migration
addPaymentStatusColumn()
  .then(() => {
    console.log('Migration completed successfully');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Migration failed:', error);
    process.exit(1);
  });
const { Pool } = require('pg');
require('dotenv').config();

// Database connection configuration
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function addNewFieldsMigration() {
  const client = await pool.connect();
  
  try {
    // Start transaction
    await client.query('BEGIN');
    
    // Add new columns to User table
    await client.query(`
      ALTER TABLE "User" 
      ADD COLUMN IF NOT EXISTS "profileImageUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "pushToken" TEXT
    `);
    
    // Add new columns to Business table
    await client.query(`
      ALTER TABLE "Business" 
      ADD COLUMN IF NOT EXISTS "profileImageUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "serviceLocation" TEXT,
      ADD COLUMN IF NOT EXISTS "serviceAreas" TEXT,
      ADD COLUMN IF NOT EXISTS "idType" TEXT,
      ADD COLUMN IF NOT EXISTS "idFrontUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "idBackUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "workDays" TEXT,
      ADD COLUMN IF NOT EXISTS "workHours" TEXT,
      ADD COLUMN IF NOT EXISTS "accountName" TEXT,
      ADD COLUMN IF NOT EXISTS "accountNumber" TEXT,
      ADD COLUMN IF NOT EXISTS "bankName" TEXT,
      ADD COLUMN IF NOT EXISTS "city" TEXT,
      ADD COLUMN IF NOT EXISTS "state" TEXT,
      ADD COLUMN IF NOT EXISTS "zipCode" TEXT,
      ADD COLUMN IF NOT EXISTS "galleryImages" TEXT
    `);
    
    // Add new columns to Staff table
    await client.query(`
      ALTER TABLE "Staff" 
      ADD COLUMN IF NOT EXISTS "profileImageUrl" TEXT
    `);
    
    // Add new columns to Service table
    await client.query(`
      ALTER TABLE "Service" 
      ADD COLUMN IF NOT EXISTS "imageUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "onSitePrice" FLOAT,
      ADD COLUMN IF NOT EXISTS "homeServicePrice" FLOAT
    `);
    
    // Commit transaction
    await client.query('COMMIT');
    
    console.log('Successfully added new fields to all tables');
  } catch (error) {
    // Rollback transaction in case of error
    await client.query('ROLLBACK');
    console.error('Error adding new fields:', error);
    throw error;
  } finally {
    client.release();
  }
}

// Run the migration
addNewFieldsMigration()
  .then(() => {
    console.log('Migration completed successfully');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Migration failed:', error);
    process.exit(1);
  });
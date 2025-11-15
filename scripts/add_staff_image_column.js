const { Client } = require('pg');

// Load environment variables
require('dotenv').config();

async function addStaffImageColumn() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false
    }
  });

  try {
    await client.connect();
    console.log('Connected to database');

    // Add the profileImageUrl column to the Staff table
    const query = `
      ALTER TABLE "Staff" 
      ADD COLUMN IF NOT EXISTS "profileImageUrl" TEXT
    `;

    await client.query(query);
    console.log('Successfully added profileImageUrl column to Staff table');

  } catch (err) {
    console.error('Error adding column:', err);
  } finally {
    await client.end();
    console.log('Database connection closed');
  }
}

addStaffImageColumn();
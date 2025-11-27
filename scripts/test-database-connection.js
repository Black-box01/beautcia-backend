// Test script to verify database connection
require('dotenv').config();
const { neon } = require('@neondatabase/serverless');

async function testDatabaseConnection() {
  try {
    // Use the same database URL as in the app
    const databaseUrl = process.env.DATABASE_URL;
    console.log('Database URL exists:', !!databaseUrl);
    
    if (!databaseUrl) {
      console.log('DATABASE_URL not found in environment variables');
      return;
    }
    
    console.log('Connecting to database...');
    
    const sql = neon(databaseUrl);
    
    // Test a simple query
    const result = await sql`SELECT 1 as test`;
    
    console.log('Database connection successful:');
    console.log('Result:', result);
    
  } catch (error) {
    console.error('Database connection failed:');
    console.error('Error name:', error.name);
    console.error('Error message:', error.message);
    console.error('Error stack:', error.stack);
  }
}

testDatabaseConnection().then(() => {
  console.log('Database test completed');
}).catch((error) => {
  console.error('Database test failed:', error);
});
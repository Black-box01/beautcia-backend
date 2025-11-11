// Test script to verify proof of identification database schema
const { neon } = require('@neondatabase/serverless');

async function testDbSchema() {
  try {
    // Use the same database URL as in the app
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    const sql = neon(databaseUrl);
    
    // Check if the required columns exist in the Business table
    const result = await sql`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns 
      WHERE table_name = 'Business' AND column_name IN ('idType', 'idFrontUrl', 'idBackUrl')
      ORDER BY ordinal_position
    `;
    
    console.log('Proof of identification columns in Business table:');
    console.table(result);
    
    if (result.length === 3) {
      console.log('✓ All required columns exist');
    } else {
      console.log('✗ Missing columns');
    }
    
    // Check current values of proof of identification fields for all businesses
    const businessResult = await sql`
      SELECT id, name, "idType", "idFrontUrl", "idBackUrl" FROM "Business" LIMIT 5
    `;
    
    console.log('Sample businesses with proof of identification data:');
    console.table(businessResult);
    
  } catch (error) {
    console.error('Test failed:', error);
  }
}

testDbSchema();
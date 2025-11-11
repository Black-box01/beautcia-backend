const { neon } = require('@neondatabase/serverless');

// Test if serviceLocation column exists
async function testServiceLocationColumn() {
  try {
    // Use the same database URL as in the app
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    const sql = neon(databaseUrl);
    
    // Check if serviceLocation column exists
    const result = await sql`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns 
      WHERE table_name = 'Business' AND column_name = 'serviceLocation'
    `;
    
    console.log('Column check result:', result);
    
    if (result.length > 0) {
      console.log('✓ serviceLocation column exists');
      console.log('Column details:', result[0]);
    } else {
      console.log('✗ serviceLocation column does not exist');
    }
    
    // Check current values
    const businesses = await sql`SELECT id, name, "serviceLocation" FROM "Business" LIMIT 5`;
    console.log('Sample businesses:', businesses);
    
  } catch (error) {
    console.error('Test failed:', error);
  }
}

testServiceLocationColumn();
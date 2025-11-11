// Test script to verify serviceLocation functionality
const { neon } = require('@neondatabase/serverless');

async function testServiceLocation() {
  try {
    // Use the same database URL as in the app
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    const sql = neon(databaseUrl);
    
    // Test inserting a business with serviceLocation
    const businessId = 'test-business-' + Date.now();
    const testResult = await sql`
      INSERT INTO "Business" (id, name, "serviceLocation", "ownerId", "createdAt", "updatedAt")
      VALUES (${businessId}, 'Test Business', 'Both', 'test-owner-id', NOW(), NOW())
      RETURNING *
    `;
    
    console.log('Insert test result:', testResult);
    
    // Test updating the serviceLocation
    const updateResult = await sql`
      UPDATE "Business" 
      SET "serviceLocation" = 'Home Service', "updatedAt" = NOW()
      WHERE id = ${businessId}
      RETURNING *
    `;
    
    console.log('Update test result:', updateResult);
    
    // Clean up - delete the test business
    await sql`DELETE FROM "Business" WHERE id = ${businessId}`;
    
    console.log('✓ ServiceLocation functionality test passed');
    
  } catch (error) {
    console.error('Test failed:', error);
  }
}

testServiceLocation();
// Test script to verify proof of identification functionality
const { neon } = require('@neondatabase/serverless');

async function testProofOfIdentification() {
  try {
    // Use the same database URL as in the app
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    const sql = neon(databaseUrl);
    
    // Test inserting a business with proof of identification
    const businessId = 'test-business-' + Date.now();
    const testResult = await sql`
      INSERT INTO "Business" (id, name, "idType", "idFrontUrl", "idBackUrl", "ownerId", "createdAt", "updatedAt")
      VALUES (${businessId}, 'Test Business', 'Passport', 'https://example.com/front.jpg', 'https://example.com/back.jpg', 'test-owner-id', NOW(), NOW())
      RETURNING *
    `;
    
    console.log('Insert test result:', testResult);
    
    // Test updating the proof of identification
    const updateResult = await sql`
      UPDATE "Business" 
      SET "idType" = 'Drivers License', "idFrontUrl" = 'https://example.com/front2.jpg', "idBackUrl" = 'https://example.com/back2.jpg', "updatedAt" = NOW()
      WHERE id = ${businessId}
      RETURNING *
    `;
    
    console.log('Update test result:', updateResult);
    
    // Test retrieving the business with proof of identification
    const getResult = await sql`
      SELECT id, name, "idType", "idFrontUrl", "idBackUrl" FROM "Business" WHERE id = ${businessId}
    `;
    
    console.log('Get test result:', getResult);
    
    // Clean up - delete the test business
    await sql`DELETE FROM "Business" WHERE id = ${businessId}`;
    
    console.log('✓ Proof of identification functionality test passed');
    
  } catch (error) {
    console.error('Test failed:', error);
  }
}

testProofOfIdentification();
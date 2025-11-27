// Test script to verify VerificationToken table and database connection
const { neon } = require('@neondatabase/serverless');

async function testVerificationToken() {
  try {
    // Use the same database URL as in the app
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    console.log('Connecting to database:', databaseUrl.split('@')[1]); // Log only the host part for security
    
    const sql = neon(databaseUrl);
    
    // Check if the VerificationToken table exists and has the correct structure
    const result = await sql`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns 
      WHERE table_name = 'VerificationToken'
      ORDER BY ordinal_position
    `;
    
    console.log('VerificationToken table structure:');
    console.table(result);
    
    // Test inserting a sample verification token
    const testUserId = 'test-user-id';
    const testToken = '123456';
    const testType = 'password_reset';
    const testExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes from now
    
    console.log('Testing insertion of a sample verification token...');
    
    // First, check if the test user exists, if not create one
    const userExists = await sql`
      SELECT id FROM "User" WHERE id = ${testUserId}
    `;
    
    if (userExists.length === 0) {
      console.log('Test user does not exist, creating one...');
      // Create a test user first
      await sql`
        INSERT INTO "User" (id, email, password, name, role, "isEmailVerified", "createdAt", "updatedAt")
        VALUES (${testUserId}, 'test@example.com', 'hashed_password', 'Test User', 'client', true, NOW(), NOW())
        ON CONFLICT (id) DO NOTHING
      `;
    }
    
    // Insert a test verification token
    const insertResult = await sql`
      INSERT INTO "VerificationToken" (id, "userId", token, type, "expiresAt", used, "createdAt")
      VALUES (uuid_generate_v4(), ${testUserId}, ${testToken}, ${testType}, ${testExpiresAt}, false, NOW())
      RETURNING *
    `;
    
    console.log('Inserted verification token:');
    console.log(insertResult[0]);
    
    // Test querying the token
    const queryResult = await sql`
      SELECT * FROM "VerificationToken" 
      WHERE "userId" = ${testUserId} AND token = ${testToken} AND type = ${testType} AND used = false AND "expiresAt" > NOW()
    `;
    
    console.log('Queried verification token:');
    console.log(queryResult[0]);
    
    // Clean up - delete the test token
    await sql`
      DELETE FROM "VerificationToken" WHERE "userId" = ${testUserId} AND token = ${testToken}
    `;
    
    console.log('✓ Database test completed successfully');
    
  } catch (error) {
    console.error('Test failed:', error.message);
    console.error('Error details:', error);
  }
}

testVerificationToken();
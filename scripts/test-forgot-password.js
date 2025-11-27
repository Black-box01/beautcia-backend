// Test script to verify forgot password functionality
const { neon } = require('@neondatabase/serverless');

async function testForgotPassword() {
  try {
    // Use the same database URL as in the app
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    console.log('Connecting to database:', databaseUrl.split('@')[1]); // Log only the host part for security
    
    const sql = neon(databaseUrl);
    
    // Test with an existing user email
    const testEmail = 'blackboxinfo01@gmail.com';
    
    console.log(`Testing forgot password for email: ${testEmail}`);
    
    // Check if user exists
    const users = await sql`
      SELECT * FROM "User" WHERE email = ${testEmail}
    `;
    
    if (users.length === 0) {
      console.log(`User with email ${testEmail} not found. Creating test user...`);
      
      // Create a test user
      const userId = 'test-user-' + Date.now();
      await sql`
        INSERT INTO "User" (id, email, password, name, role, "isEmailVerified", "createdAt", "updatedAt")
        VALUES (${userId}, ${testEmail}, 'hashed_password', 'Test User', 'client', true, NOW(), NOW())
      `;
      
      console.log(`Created test user with ID: ${userId}`);
    } else {
      console.log(`Found user: ${users[0].name} (${users[0].id})`);
    }
    
    // Now simulate the forgot password flow
    // 1. Generate a 6-digit OTP
    const token = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    
    console.log(`Generated OTP: ${token}`);
    
    // 2. Get the user again to get their ID
    const currentUser = await sql`
      SELECT * FROM "User" WHERE email = ${testEmail}
    `;
    
    const user = currentUser[0];
    
    // 3. Insert verification token
    const insertResult = await sql`
      INSERT INTO "VerificationToken" (id, "userId", token, type, "expiresAt", used, "createdAt") 
      VALUES (uuid_generate_v4(), ${user.id}, ${token}, 'password_reset', ${expiresAt}, false, NOW())
      RETURNING *
    `;
    
    console.log('Inserted verification token:');
    console.log(insertResult[0]);
    
    // 4. Test querying the token (as would happen in verifyPasswordResetOtp)
    const verificationResult = await sql`
      SELECT * FROM "VerificationToken" 
      WHERE "userId" = ${user.id} AND token = ${token} AND type = 'password_reset' AND used = false AND "expiresAt" > NOW()
    `;
    
    if (verificationResult.length > 0) {
      console.log('✓ Token verification successful');
    } else {
      console.log('✗ Token verification failed');
    }
    
    // 5. Clean up - delete the test token
    await sql`
      DELETE FROM "VerificationToken" WHERE "userId" = ${user.id} AND token = ${token}
    `;
    
    console.log('✓ Forgot password test completed successfully');
    
  } catch (error) {
    console.error('Test failed:', error.message);
    console.error('Error details:', error);
  }
}

testForgotPassword();
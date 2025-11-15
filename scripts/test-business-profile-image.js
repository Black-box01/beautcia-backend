const { neon } = require('@neondatabase/serverless');

async function testBusinessProfileImage() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Testing business profile image functionality...');
    console.log('Database URL:', databaseUrl);
    
    const sql = neon(databaseUrl);
    
    // First, let's get a business ID to use for testing
    const businesses = await sql(`
      SELECT id, name, "profileImageUrl" FROM "Business" LIMIT 1
    `);
    
    if (businesses.length === 0) {
      console.log('No businesses found in the database. Please create a business first.');
      return;
    }
    
    const business = businesses[0];
    console.log(`Business found: ${business.name} (ID: ${business.id})`);
    console.log(`Current profile image URL: ${business.profileImageUrl || 'None'}`);
    
    // Update the business with a test profile image URL
    console.log('\n--- Updating business with test profile image URL ---');
    const testImageUrl = 'https://example.com/test-business-profile.jpg';
    
    const updateResult = await sql(`
      UPDATE "Business" 
      SET "profileImageUrl" = $1, "updatedAt" = NOW()
      WHERE id = $2
      RETURNING *
    `, [testImageUrl, business.id]);
    
    console.log('Business updated with profile image URL:', updateResult[0].profileImageUrl);
    
    // Verify the business can be retrieved with its profile image URL
    console.log('\n--- Retrieving business to verify profile image URL ---');
    const businessResult = await sql(`
      SELECT id, name, "profileImageUrl"
      FROM "Business" 
      WHERE id = $1
    `, [business.id]);
    
    const updatedBusiness = businessResult[0];
    console.log('Retrieved business:');
    console.log(JSON.stringify(updatedBusiness, null, 2));
    
    // Check that the profile image URL is correctly stored
    if (updatedBusiness.profileImageUrl === testImageUrl) {
      console.log('\n✅ Business profile image URL correctly stored and retrieved!');
    } else {
      console.log('\n❌ Business profile image URL not correctly stored or retrieved');
    }
    
    console.log('\n✅ Test completed successfully!');
    
  } catch (error) {
    console.error('Error in business profile image test:', error);
  }
}

testBusinessProfileImage();
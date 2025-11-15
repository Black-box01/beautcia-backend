const { neon } = require('@neondatabase/serverless');

async function testLocationUpdate() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Testing location update functionality...');
    console.log('Database URL:', databaseUrl);
    
    const sql = neon(databaseUrl);
    
    // Get a business ID to use for testing
    const businesses = await sql(`
      SELECT id FROM "Business" LIMIT 1
    `);
    
    if (businesses.length === 0) {
      console.log('No businesses found in the database.');
      return;
    }
    
    const businessId = businesses[0].id;
    console.log(`Using business ID: ${businessId}`);
    
    // Get current business data
    console.log('\n--- Current business location data ---');
    const currentBusiness = await sql(`
      SELECT id, name, address, location, "serviceLocation" FROM "Business" WHERE id = $1
    `, [businessId]);
    
    console.log('Current data:', JSON.stringify(currentBusiness[0], null, 2));
    
    // Update business with comprehensive location information
    console.log('\n--- Updating business with comprehensive location data ---');
    const updatedBusiness = await sql(`
      UPDATE "Business" 
      SET 
        address = $1,
        location = $2,
        "serviceLocation" = $3,
        "updatedAt" = NOW()
      WHERE id = $4
      RETURNING *
    `, [
      '123 Business Street, Lagos, Lagos State 100001, Nigeria',
      '6.457400, 3.393100', // Lagos coordinates
      'Both', // Both home and on-site services
      businessId
    ]);
    
    console.log('Updated business data:', JSON.stringify(updatedBusiness[0], null, 2));
    
    // Verify the update
    console.log('\n--- Verifying update ---');
    const verifiedBusiness = await sql(`
      SELECT id, name, address, location, "serviceLocation" FROM "Business" WHERE id = $1
    `, [businessId]);
    
    console.log('Verified data:', JSON.stringify(verifiedBusiness[0], null, 2));
    
    // Check that all fields were properly updated
    const business = verifiedBusiness[0];
    if (
      business.address === '123 Business Street, Lagos, Lagos State 100001, Nigeria' &&
      business.location === '6.457400, 3.393100' &&
      business.serviceLocation === 'Both'
    ) {
      console.log('\n✅ Location update test completed successfully!');
    } else {
      console.log('\n❌ Location update test failed - data mismatch');
    }
    
  } catch (error) {
    console.error('Error in location update test:', error);
  }
}

testLocationUpdate();
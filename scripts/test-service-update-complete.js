const { neon } = require('@neondatabase/serverless');

async function testServiceUpdateComplete() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Testing complete service update functionality...');
    console.log('Database URL:', databaseUrl);
    
    const sql = neon(databaseUrl);
    
    // First, let's get a business ID to use for testing
    const businesses = await sql(`
      SELECT id FROM "Business" LIMIT 1
    `);
    
    if (businesses.length === 0) {
      console.log('No businesses found in the database. Please create a business first.');
      return;
    }
    
    const businessId = businesses[0].id;
    console.log(`Using business ID: ${businessId}`);
    
    // Create a test service
    console.log('\n--- Creating test service ---');
    const createResult = await sql(`
      INSERT INTO "Service" (id, name, description, category, price, duration, "businessId", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
      RETURNING *
    `, [
      'service_' + Math.random().toString(36).substr(2, 9),
      'Test Service for Complete Update',
      'A test service to verify complete update functionality',
      'Test',
      1000,
      30,
      businessId
    ]);
    
    const serviceId = createResult[0].id;
    console.log('Service created with ID:', serviceId);
    
    // Update the service with all new fields
    console.log('\n--- Updating service with all new fields ---');
    const updateResult = await sql(`
      UPDATE "Service" 
      SET "imageUrl" = $1, "onSitePrice" = $2, "homeServicePrice" = $3, duration = $4, "updatedAt" = NOW()
      WHERE id = $5
      RETURNING *
    `, [
      'https://example.com/test-service-image.jpg',
      1500,
      2000,
      45,
      serviceId
    ]);
    
    console.log('Service updated successfully:');
    console.log(JSON.stringify(updateResult[0], null, 2));
    
    // Verify the update
    console.log('\n--- Verifying update ---');
    const verification = await sql(`
      SELECT id, name, "imageUrl", "onSitePrice", "homeServicePrice", duration
      FROM "Service" 
      WHERE id = $1
    `, [serviceId]);
    
    console.log('Update verification:');
    console.log(JSON.stringify(verification[0], null, 2));
    
    // Check that all fields are correctly set
    const service = verification[0];
    if (service.imageUrl === 'https://example.com/test-service-image.jpg' &&
        service.onSitePrice === 1500 &&
        service.homeServicePrice === 2000 &&
        service.duration === 45) {
      console.log('\n✅ All fields updated correctly!');
    } else {
      console.log('\n❌ Some fields were not updated correctly');
    }
    
    // Clean up - delete the test service
    await sql(`
      DELETE FROM "Service" WHERE id = $1
    `, [serviceId]);
    
    console.log('\n✅ Test completed successfully!');
    
  } catch (error) {
    console.error('Error in complete service update test:', error);
  }
}

testServiceUpdateComplete();
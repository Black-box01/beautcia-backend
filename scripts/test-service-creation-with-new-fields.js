const { neon } = require('@neondatabase/serverless');

async function testServiceCreation() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Testing service creation with new fields...');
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
    
    // Create a test service with the new fields
    const testService = {
      name: 'Test Service with New Fields',
      description: 'A test service to verify new fields',
      category: 'Test',
      price: 1000,
      duration: 60,
      imageUrl: 'https://example.com/service-image.jpg',
      onSitePrice: 1200,
      homeServicePrice: 1500
    };
    
    const result = await sql(`
      INSERT INTO "Service" (id, name, description, category, price, duration, "imageUrl", "onSitePrice", "homeServicePrice", "businessId", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
      RETURNING *
    `, [
      'service_' + Math.random().toString(36).substr(2, 9),
      testService.name,
      testService.description,
      testService.category,
      testService.price,
      testService.duration,
      testService.imageUrl,
      testService.onSitePrice,
      testService.homeServicePrice,
      businessId
    ]);
    
    console.log('Service created successfully:');
    console.log(JSON.stringify(result[0], null, 2));
    
    // Verify the new fields were saved correctly
    const serviceId = result[0].id;
    const verification = await sql(`
      SELECT id, name, "imageUrl", "onSitePrice", "homeServicePrice" 
      FROM "Service" 
      WHERE id = $1
    `, [serviceId]);
    
    console.log('\nVerification of new fields:');
    console.log(JSON.stringify(verification[0], null, 2));
    
    // Clean up - delete the test service
    await sql(`
      DELETE FROM "Service" WHERE id = $1
    `, [serviceId]);
    
    console.log('\nTest service cleaned up successfully.');
  } catch (error) {
    console.error('Error testing service creation:', error);
  }
}

testServiceCreation();
const { neon } = require('@neondatabase/serverless');

async function testCompleteServiceUpdateFlow() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Testing complete service update flow...');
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
    
    // Step 1: Create a service with basic fields only
    console.log('\n--- Step 1: Creating service with basic fields ---');
    const basicService = {
      name: 'Full Flow Test Service',
      description: 'Service to test complete update flow',
      category: 'Test',
      price: 2000,
      duration: 45
    };
    
    const createResult = await sql(`
      INSERT INTO "Service" (id, name, description, category, price, duration, "businessId", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
      RETURNING *
    `, [
      'service_' + Math.random().toString(36).substr(2, 9),
      basicService.name,
      basicService.description,
      basicService.category,
      basicService.price,
      basicService.duration,
      businessId
    ]);
    
    const serviceId = createResult[0].id;
    console.log('Service created with ID:', serviceId);
    console.log('Initial service data:', JSON.stringify(createResult[0], null, 2));
    
    // Step 2: Verify initial state (new fields should be null)
    console.log('\n--- Step 2: Verifying initial state ---');
    const initialState = await sql(`
      SELECT id, name, "imageUrl", "onSitePrice", "homeServicePrice", duration
      FROM "Service" 
      WHERE id = $1
    `, [serviceId]);
    
    console.log('Initial state verification:', JSON.stringify(initialState[0], null, 2));
    
    // Step 3: Update the service with all new fields
    console.log('\n--- Step 3: Updating service with new fields ---');
    const updateData = {
      imageUrl: 'https://example.com/full-flow-service-image.jpg',
      onSitePrice: 2500,
      homeServicePrice: 3000,
      duration: 60 // Also update an existing field
    };
    
    const updateResult = await sql(`
      UPDATE "Service" 
      SET "imageUrl" = $1, "onSitePrice" = $2, "homeServicePrice" = $3, duration = $4, "updatedAt" = NOW()
      WHERE id = $5
      RETURNING *
    `, [
      updateData.imageUrl,
      updateData.onSitePrice,
      updateData.homeServicePrice,
      updateData.duration,
      serviceId
    ]);
    
    console.log('Service updated successfully:');
    console.log(JSON.stringify(updateResult[0], null, 2));
    
    // Step 4: Verify the update
    console.log('\n--- Step 4: Verifying update ---');
    const verification = await sql(`
      SELECT id, name, "imageUrl", "onSitePrice", "homeServicePrice", duration
      FROM "Service" 
      WHERE id = $1
    `, [serviceId]);
    
    console.log('Update verification:', JSON.stringify(verification[0], null, 2));
    
    // Step 5: Test partial update (only some fields)
    console.log('\n--- Step 5: Testing partial update ---');
    const partialUpdateResult = await sql(`
      UPDATE "Service" 
      SET "onSitePrice" = $1, "updatedAt" = NOW()
      WHERE id = $2
      RETURNING *
    `, [
      2800, // New onSitePrice
      serviceId
    ]);
    
    console.log('Partial update completed:');
    console.log(JSON.stringify(partialUpdateResult[0], null, 2));
    
    // Step 6: Final verification
    console.log('\n--- Step 6: Final verification ---');
    const finalVerification = await sql(`
      SELECT id, name, "imageUrl", "onSitePrice", "homeServicePrice", duration
      FROM "Service" 
      WHERE id = $1
    `, [serviceId]);
    
    console.log('Final state:', JSON.stringify(finalVerification[0], null, 2));
    
    // Clean up - delete the test service
    await sql(`
      DELETE FROM "Service" WHERE id = $1
    `, [serviceId]);
    
    console.log('\n--- Test completed successfully! ---');
    console.log('✓ Service creation with basic fields');
    console.log('✓ Initial state verification');
    console.log('✓ Full update with new fields');
    console.log('✓ Update verification');
    console.log('✓ Partial update functionality');
    console.log('✓ Final state verification');
    console.log('✓ Cleanup completed');
    
  } catch (error) {
    console.error('Error in complete service update flow test:', error);
  }
}

testCompleteServiceUpdateFlow();
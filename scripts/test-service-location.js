// Test script to verify serviceLocation functionality
const { DatabaseService } = require('../dist/database/database.service');

async function testServiceLocation() {
  try {
    // Initialize database service
    const databaseService = new DatabaseService();
    
    // Test if serviceLocation column exists
    const result = await databaseService.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'Business' AND column_name = 'serviceLocation'
    `);
    
    if (result.length > 0) {
      console.log('serviceLocation column exists:', result[0]);
    } else {
      console.log('serviceLocation column does not exist');
    }
    
    // Test updating a business with serviceLocation
    // Note: You'll need to replace 'test-business-id' with an actual business ID
    /*
    const updateResult = await databaseService.query(
      'UPDATE "Business" SET "serviceLocation" = $1, "updatedAt" = NOW() WHERE id = $2 RETURNING *',
      ['Both', 'test-business-id']
    );
    
    console.log('Update result:', updateResult);
    */
    
    process.exit(0);
  } catch (error) {
    console.error('Test failed:', error);
    process.exit(1);
  }
}

testServiceLocation();
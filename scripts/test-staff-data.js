const { neon } = require('@neondatabase/serverless');

async function testStaffData() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Testing staff data retrieval...');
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
    
    // Get all staff data for this business
    console.log('\n--- Retrieving all staff data ---');
    const staffData = await sql(`
      SELECT s.*, u.email as "userEmail", u.name as "userName" 
      FROM "Staff" s 
      LEFT JOIN "User" u ON s."userId" = u.id 
      WHERE s."businessId" = $1
    `, [businessId]);
    
    console.log(`Found ${staffData.length} staff members:`);
    console.log(JSON.stringify(staffData, null, 2));
    
    // Get detailed information for the first staff member if available
    if (staffData.length > 0) {
      const firstStaff = staffData[0];
      console.log('\n--- Detailed staff information ---');
      console.log('Staff ID:', firstStaff.id);
      console.log('Name:', firstStaff.name);
      console.log('Title:', firstStaff.title || 'N/A');
      console.log('Specialization:', firstStaff.specialization || 'N/A');
      console.log('Experience:', firstStaff.experience || 'N/A');
      console.log('Rating:', firstStaff.rating);
      console.log('Review Count:', firstStaff.reviewCount);
      console.log('Is Available:', firstStaff.isAvailable);
      console.log('Profile Image URL:', firstStaff.profileImageUrl || 'N/A');
      console.log('Created At:', firstStaff.createdAt);
      console.log('Updated At:', firstStaff.updatedAt);
      console.log('User Email:', firstStaff.userEmail || 'N/A');
      console.log('User Name:', firstStaff.userName || 'N/A');
    }
    
    console.log('\n✅ Test completed successfully!');
    
  } catch (error) {
    console.error('Error in staff data test:', error);
  }
}

testStaffData();
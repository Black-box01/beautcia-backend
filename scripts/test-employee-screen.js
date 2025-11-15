const { neon } = require('@neondatabase/serverless');

async function testEmployeeScreen() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Testing employee screen data retrieval...');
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
    
    // Get all staff data for this business (same query as used in the frontend)
    console.log('\n--- Retrieving staff data for employee screen ---');
    const staffData = await sql(`
      SELECT s.*, u.email as "userEmail", u.name as "userName" 
      FROM "Staff" s 
      LEFT JOIN "User" u ON s."userId" = u.id 
      WHERE s."businessId" = $1
    `, [businessId]);
    
    console.log(`Found ${staffData.length} staff members:`);
    
    // Display the data that would be shown in the employee screen
    staffData.forEach((employee, index) => {
      console.log(`\n--- Employee ${index + 1} ---`);
      console.log('Name:', employee.name);
      console.log('Title:', employee.title || 'N/A');
      console.log('Specialization:', employee.specialization || 'N/A');
      console.log('Experience:', employee.experience || 'N/A');
      console.log('Rating:', employee.rating);
      console.log('Review Count:', employee.reviewCount);
      console.log('Status:', employee.isAvailable ? 'Active' : 'On Leave');
      console.log('Profile Image URL:', employee.profileImageUrl || 'N/A');
    });
    
    // Test the filtering logic used in the frontend
    const activeStaff = staffData.filter(staff => staff.isAvailable);
    const onLeaveStaff = staffData.filter(staff => !staff.isAvailable);
    
    console.log('\n--- Summary Statistics ---');
    console.log('Total Staff:', staffData.length);
    console.log('Active Staff:', activeStaff.length);
    console.log('On Leave Staff:', onLeaveStaff.length);
    
    console.log('\n✅ Employee screen data test completed successfully!');
    
  } catch (error) {
    console.error('Error in employee screen data test:', error);
  }
}

testEmployeeScreen();
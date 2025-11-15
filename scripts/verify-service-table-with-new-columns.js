const { neon } = require('@neondatabase/serverless');

async function verifyServiceTable() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Verifying Service table structure...');
    console.log('Database URL:', databaseUrl);
    
    const sql = neon(databaseUrl);
    
    // Check the structure of the Service table
    const result = await sql(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'Service'
      ORDER BY ordinal_position
    `);
    
    console.log('Service table columns:');
    result.forEach(column => {
      console.log(`- ${column.column_name}: ${column.data_type}`);
    });
    
    // Check if our new columns exist
    const newColumns = ['imageUrl', 'onSitePrice', 'homeServicePrice'];
    const existingColumns = result.map(col => col.column_name);
    
    console.log('\nVerifying new columns:');
    newColumns.forEach(column => {
      if (existingColumns.includes(column)) {
        console.log(`✓ ${column} column exists`);
      } else {
        console.log(`✗ ${column} column is missing`);
      }
    });
  } catch (error) {
    console.error('Error verifying Service table:', error);
  }
}

verifyServiceTable();
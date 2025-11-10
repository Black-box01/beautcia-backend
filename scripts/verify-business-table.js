const { neon } = require('@neondatabase/serverless');

async function verifyTable() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    console.log('Verifying Business table structure...');
    
    const sql = neon(databaseUrl);
    
    // Get table info
    const result = await sql(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'Business'
      ORDER BY ordinal_position
    `);
    
    console.log('Business table columns:');
    result.forEach(column => {
      console.log(`- ${column.column_name}: ${column.data_type}`);
    });
  } catch (error) {
    console.error('Error verifying table:', error);
  }
}

verifyTable();
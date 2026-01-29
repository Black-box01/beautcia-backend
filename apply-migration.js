const { Pool } = require('pg');

// Database connection configuration
const pool = new Pool({
  connectionString: 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require'
});

async function applyMigration() {
  const client = await pool.connect();
  
  try {
    console.log('Connected to database');
    
    // Read the migration SQL file
    const fs = require('fs');
    const path = require('path');
    const migrationSql = fs.readFileSync(path.join(__dirname, 'migrations', '20260123000000_add_support_message_table', 'migration.sql'), 'utf8');
    
    console.log('Executing migration...');
    await client.query(migrationSql);
    console.log('Migration applied successfully!');
    
  } catch (error) {
    console.error('Error applying migration:', error);
  } finally {
    client.release();
    await pool.end();
  }
}

applyMigration();
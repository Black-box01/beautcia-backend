const { neon } = require('@neondatabase/serverless');

async function applyMigration() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Applying service image and pricing migration...');
    console.log('Database URL:', databaseUrl);
    
    const sql = neon(databaseUrl);
    
    // Add new columns to Service table
    const result = await sql(`
      ALTER TABLE "Service" 
      ADD COLUMN IF NOT EXISTS "imageUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "onSitePrice" DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS "homeServicePrice" DOUBLE PRECISION
    `);
    
    console.log('Migration applied successfully!', result);
  } catch (error) {
    console.error('Error applying migration:', error);
  }
}

applyMigration();
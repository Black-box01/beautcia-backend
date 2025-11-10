const { neon } = require('@neondatabase/serverless');

async function applyMigration() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Applying business profile fields migration...');
    console.log('Database URL:', databaseUrl);
    
    const sql = neon(databaseUrl);
    
    // Add new columns to Business table
    const result = await sql(`
      ALTER TABLE "Business" 
      ADD COLUMN IF NOT EXISTS "serviceLocation" TEXT,
      ADD COLUMN IF NOT EXISTS "idType" TEXT,
      ADD COLUMN IF NOT EXISTS "idFrontUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "idBackUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "workDays" TEXT,
      ADD COLUMN IF NOT EXISTS "workHours" TEXT
    `);
    
    console.log('Migration applied successfully!', result);
  } catch (error) {
    console.error('Error applying migration:', error);
  }
}

applyMigration();
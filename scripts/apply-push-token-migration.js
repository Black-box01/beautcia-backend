const { neon } = require('@neondatabase/serverless');

async function applyPushTokenMigration() {
  try {
    // Get database URL from environment
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_WfGINqDyb3w6@ep-lively-brook-agdi4d57-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    
    if (!databaseUrl) {
      throw new Error('No database connection string was provided');
    }
    
    console.log('Applying push token migration...');
    console.log('Database URL:', databaseUrl);
    
    const sql = neon(databaseUrl);
    
    // Add pushToken column to User table
    const result = await sql(`
      ALTER TABLE "User" 
      ADD COLUMN IF NOT EXISTS "pushToken" TEXT
    `);
    
    console.log('Push token migration applied successfully!', result);
  } catch (error) {
    console.error('Error applying push token migration:', error);
  }
}

applyPushTokenMigration();
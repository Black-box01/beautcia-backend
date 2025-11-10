import { DatabaseService } from '../src/database/database.service';
import { ConfigService } from '@nestjs/config';

async function applyMigration() {
  const configService = new ConfigService();
  const databaseService = new DatabaseService(configService);
  
  try {
    console.log('Applying business profile fields migration...');
    
    // Add new columns to Business table
    await databaseService.query(`
      ALTER TABLE "Business" 
      ADD COLUMN IF NOT EXISTS "serviceLocation" TEXT,
      ADD COLUMN IF NOT EXISTS "idType" TEXT,
      ADD COLUMN IF NOT EXISTS "idFrontUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "idBackUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "workDays" TEXT,
      ADD COLUMN IF NOT EXISTS "workHours" TEXT
    `);
    
    console.log('Migration applied successfully!');
  } catch (error) {
    console.error('Error applying migration:', error);
  }
}

applyMigration();
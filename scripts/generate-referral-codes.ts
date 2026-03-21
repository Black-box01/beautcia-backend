import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { config } from 'dotenv';

// Load environment variables
config({ path: '.env' });

// Create a PostgreSQL connection pool
const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);

const prisma = new PrismaClient({ adapter });

async function generateReferralCode(): Promise<string> {
  const { v4: uuidv4 } = await import('uuid');
  const baseCode = uuidv4().replace(/-/g, '').substring(0, 8).toUpperCase();
  
  // Ensure uniqueness by checking database
  const existing = await prisma.user.findFirst({
    where: { referralCode: baseCode }
  });
  
  if (existing) {
    // Recursively generate new code if exists
    return generateReferralCode();
  }
  
  return baseCode;
}

async function generateReferralCodesForExistingUsers() {
  try {
    console.log('Starting referral code generation for existing users...\n');
    
    // Get all users without referral codes
    const usersWithoutCodes = await prisma.user.findMany({
      where: {
        referralCode: null
      },
      select: {
        id: true,
        email: true,
        name: true
      }
    });
    
    console.log(`Found ${usersWithoutCodes.length} users without referral codes.\n`);
    
    let updatedCount = 0;
    
    for (const user of usersWithoutCodes) {
      try {
        const referralCode = await generateReferralCode();
        
        await prisma.user.update({
          where: { id: user.id },
          data: { referralCode }
        });
        
        console.log(`✓ Generated code "${referralCode}" for ${user.name} (${user.email})`);
        updatedCount++;
      } catch (error) {
        console.error(`✗ Failed to generate code for ${user.email}:`, error.message);
      }
    }
    
    console.log(`\n=== SUMMARY ===`);
    console.log(`Users updated: ${updatedCount}`);
    console.log(`Total processed: ${usersWithoutCodes.length}`);
    
    // Show sample of generated codes
    const sampleUsers = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        referralCode: true
      },
      take: 10
    });
    
    console.log('\nSample of generated referral codes:');
    console.log('=====================================');
    sampleUsers.forEach(user => {
      console.log(`${user.name.padEnd(20)} - ${user.referralCode}`);
    });
    
  } catch (error) {
    console.error('Error generating referral codes:', error);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

generateReferralCodesForExistingUsers();
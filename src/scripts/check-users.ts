
import { PrismaClient } from '@prisma/client';
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL,
    },
  },
});

async function checkUsers() {
  console.log('Checking users in database...');
  try {
    const users = await prisma.user.findMany({
      where: {
        role: {
          in: ['admin', 'ADMIN', 'Admin']
        }
      }
    });

    console.log(`Found ${users.length} admin users:`);
    users.forEach(user => {
      console.log(`- ID: ${user.id}, Email: ${user.email}, Role: '${user.role}'`);
    });

    // Also check first 5 users of any role
    const allUsers = await prisma.user.findMany({ take: 5 });
    console.log('\nFirst 5 users in DB:');
    allUsers.forEach(user => {
      console.log(`- ID: ${user.id}, Email: ${user.email}, Role: '${user.role}'`);
    });

  } catch (error) {
    console.error('Error checking users:', error);
  } finally {
    await prisma.$disconnect();
  }
}

checkUsers();

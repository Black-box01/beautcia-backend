import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

async function testConnection() {
  try {
    // Create a PostgreSQL connection pool
    const connectionString = process.env.DATABASE_URL;
    const pool = new Pool({ connectionString });
    const adapter = new PrismaPg(pool);
    
    const prisma = new PrismaClient({ adapter });
    
    // Test the connection
    await prisma.$connect();
    console.log('Successfully connected to the database!');
    
    // Run a simple query
    const result = await prisma.$queryRaw`SELECT 1 as test`;
    console.log('Query result:', result);
    
    await prisma.$disconnect();
  } catch (error) {
    console.error('Error connecting to the database:', error);
  }
}

testConnection();
#!/usr/bin/env node

/**
 * Prisma Schema Verification Script for Beautcia
 * 
 * This script verifies that the Prisma schema is correctly configured
 * and that the database connection can be established.
 */

const { PrismaClient } = require('@prisma/client');

async function verifySchema() {
  console.log('Beautcia Prisma Schema Verification');
  console.log('===================================\n');
  
  const prisma = new PrismaClient();
  
  try {
    // Test database connection
    console.log('Testing database connection...');
    await prisma.$connect();
    console.log('✅ Database connection successful\n');
    
    // Check if tables exist by querying for counts
    console.log('Checking database schema...');
    
    const userCount = await prisma.user.count();
    console.log(`✅ User table exists with ${userCount} records`);
    
    const serviceCount = await prisma.service.count();
    console.log(`✅ Service table exists with ${serviceCount} records`);
    
    const bookingCount = await prisma.booking.count();
    console.log(`✅ Booking table exists with ${bookingCount} records`);
    
    console.log('\n✅ All schema verification checks passed!');
    
  } catch (error) {
    console.log('❌ Schema verification failed:');
    console.log(error.message);
    
    if (error.message.includes('relation') || error.message.includes('table')) {
      console.log('\n💡 Tip: You may need to run database migrations:');
      console.log('   npx prisma migrate dev --name init');
    }
  } finally {
    await prisma.$disconnect();
  }
}

verifySchema();
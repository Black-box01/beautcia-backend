#!/usr/bin/env node

/**
 * Database Clear Script for Beautcia
 * 
 * This script clears all data from the database by dropping and recreating tables.
 */

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function clearDatabase() {
  try {
    console.log('Clearing database...');
    
    // Delete all data from tables in the correct order to avoid foreign key constraints
    await prisma.review.deleteMany();
    await prisma.message.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.service.deleteMany();
    await prisma.staff.deleteMany();
    await prisma.business.deleteMany();
    await prisma.verificationToken.deleteMany();
    await prisma.user.deleteMany();
    
    console.log('✅ Database cleared successfully!');
  } catch (error) {
    console.error('❌ Error clearing database:', error.message);
  } finally {
    await prisma.$disconnect();
  }
}

// Check if this script is being run directly
if (require.main === module) {
  clearDatabase();
}

module.exports = { clearDatabase };
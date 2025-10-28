#!/usr/bin/env node

/**
 * OTP Testing Script for Beautcia
 * 
 * This script tests the OTP functionality by generating and verifying
 * a test OTP for a user.
 */

const { PrismaClient } = require('@prisma/client');

async function testOtp() {
  console.log('Beautcia OTP Testing');
  console.log('====================\n');
  
  const prisma = new PrismaClient();
  
  try {
    // Check if we have any users
    const userCount = await prisma.user.count();
    console.log(`Found ${userCount} users in the database`);
    
    if (userCount === 0) {
      console.log('⚠️  No users found. Please create a user first.');
      return;
    }
    
    // Get the first user
    const user = await prisma.user.findFirst();
    console.log(`Testing OTP for user: ${user.email}\n`);
    
    // Generate a test OTP (6 digits)
    const testOtp = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    
    console.log(`Generated OTP: ${testOtp}`);
    console.log(`Expires at: ${expiresAt.toISOString()}\n`);
    
    // Store the OTP in the database
    const verificationToken = await prisma.verificationToken.create({
      data: {
        userId: user.id,
        token: testOtp,
        type: 'email_verification',
        expiresAt: expiresAt,
      },
    });
    
    console.log('✅ OTP stored in database successfully');
    console.log(`Token ID: ${verificationToken.id}\n`);
    
    // Verify the OTP
    const record = await prisma.verificationToken.findFirst({
      where: { 
        userId: user.id, 
        token: testOtp, 
        type: 'email_verification', 
        used: false 
      },
    });
    
    if (!record) {
      console.log('❌ OTP verification failed - token not found');
      return;
    }
    
    if (record.expiresAt < new Date()) {
      console.log('❌ OTP verification failed - token expired');
      return;
    }
    
    console.log('✅ OTP verification successful');
    console.log('✅ OTP is valid and not expired\n');
    
    // Mark the OTP as used
    await prisma.verificationToken.update({
      where: { id: record.id },
      data: { used: true }
    });
    
    console.log('✅ OTP marked as used\n');
    
    // Try to verify the same OTP again (should fail)
    const record2 = await prisma.verificationToken.findFirst({
      where: { 
        userId: user.id, 
        token: testOtp, 
        type: 'email_verification', 
        used: false 
      },
    });
    
    if (!record2) {
      console.log('✅ Second verification correctly failed - token already used');
    }
    
  } catch (error) {
    console.error('❌ OTP testing failed:');
    console.error(error.message);
  } finally {
    await prisma.$disconnect();
  }
}

// Run the test
testOtp();
#!/usr/bin/env node

/**
 * Backend Setup Script for Beautcia
 * 
 * This script provides guidance for setting up the Beautcia backend.
 * It checks for required environment variables and provides instructions
 * for completing the setup.
 */

const fs = require('fs');
const path = require('path');

console.log('Beautcia Backend Setup Script');
console.log('============================\n');

// Check if .env file exists
const envPath = path.join(__dirname, '..', '.env');
if (!fs.existsSync(envPath)) {
  console.log('❌ .env file not found!');
  console.log('Please create a .env file based on the .env.example template.\n');
  process.exit(1);
}

console.log('✅ .env file found\n');

// Check for required environment variables
const requiredEnvVars = [
  'DATABASE_URL',
  'JWT_SECRET',
  'EMAIL_HOST',
  'EMAIL_PORT',
  'EMAIL_USER',
  'EMAIL_PASS',
  'EMAIL_FROM'
];

console.log('Checking environment variables...\n');

const missingEnvVars = [];
const envContent = fs.readFileSync(envPath, 'utf8');
const envLines = envContent.split('\n');

requiredEnvVars.forEach(envVar => {
  const hasVar = envLines.some(line => 
    line.startsWith(envVar) && !line.includes('your_') && !line.includes('example')
  );
  
  if (!hasVar) {
    missingEnvVars.push(envVar);
  }
});

if (missingEnvVars.length > 0) {
  console.log('⚠️  The following environment variables need to be configured:');
  missingEnvVars.forEach(envVar => console.log(`   - ${envVar}`));
  console.log('\nPlease update your .env file with actual values.\n');
} else {
  console.log('✅ All required environment variables appear to be set\n');
}

// Provide setup instructions
console.log('Setup Instructions:');
console.log('1. Install dependencies:');
console.log('   npm install\n');
console.log('2. For local development with SQLite:');
console.log('   cp .env.development .env.local');
console.log('   npm run init-db\n');
console.log('3. For production with Aiven PostgreSQL:');
console.log('   Update .env with your Aiven PostgreSQL connection string');
console.log('   npm run init-db\n');
console.log('4. Generate Prisma client:');
console.log('   npx prisma generate\n');
console.log('5. Build the application:');
console.log('   npm run build\n');
console.log('6. Start the development server:');
console.log('   npm run start:dev\n');

console.log('The backend server will start on port 3001 by default.');
console.log('Make sure the frontend is configured to connect to this endpoint.');
#!/usr/bin/env node

/**
 * Neon PostgreSQL Setup Script for Beautcia
 * 
 * This script helps configure the project to use Neon PostgreSQL.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

console.log('Beautcia Neon PostgreSQL Setup');
console.log('=============================\n');

// Function to copy neon environment file to .env.local
function setupNeonEnvironment() {
  const neonEnvPath = path.join(__dirname, '..', '.env.neon');
  const localEnvPath = path.join(__dirname, '..', '.env.local');
  
  try {
    // Check if .env.neon exists
    if (!fs.existsSync(neonEnvPath)) {
      console.error('❌ .env.neon file not found. Please create it first.');
      return false;
    }
    
    // Copy .env.neon to .env.local
    fs.copyFileSync(neonEnvPath, localEnvPath);
    console.log('✅ Successfully copied .env.neon to .env.local');
    
    // Read the content to show instructions
    const envContent = fs.readFileSync(localEnvPath, 'utf8');
    if (envContent.includes('username:password@your-host.cloud.neon.tech')) {
      console.log('\n📝 IMPORTANT: You need to update the DATABASE_URL in .env.local with your actual Neon connection string.');
      console.log('   Find this line in .env.local:');
      console.log('   DATABASE_URL="postgresql://username:password@your-host.cloud.neon.tech:5432/neondb?sslmode=require"');
      console.log('   And replace it with your actual Neon connection string.');
    }
    
    return true;
  } catch (error) {
    console.error('❌ Failed to setup Neon environment:', error.message);
    return false;
  }
}

// Function to show next steps
function showNextSteps() {
  console.log('\n📋 Next steps to complete Neon PostgreSQL setup:');
  console.log('1. Update the DATABASE_URL in .env.local with your Neon connection string');
  console.log('2. Install dependencies (if not already done): npm install');
  console.log('3. Generate Prisma client: npx prisma generate');
  console.log('4. Run database migrations: npx prisma migrate deploy');
  console.log('5. Start the server: npm run start');
  
  console.log('\n📖 For detailed instructions, check the NEON_POSTGRESQL_SETUP.md file');
}

// Function to perform complete setup
async function performCompleteSetup() {
  console.log('Performing complete Neon PostgreSQL setup...');
  
  // Setup environment
  if (!setupNeonEnvironment()) {
    return false;
  }
  
  console.log('\n✅ Environment setup completed!');
  return true;
}

// Function to check if Prisma is installed
function checkPrismaInstallation() {
  try {
    execSync('npx prisma --version', { stdio: 'ignore' });
    return true;
  } catch (error) {
    return false;
  }
}

// Function to generate Prisma client
function generatePrismaClient() {
  try {
    console.log('\n🔄 Generating Prisma client...');
    execSync('npx prisma generate', { stdio: 'inherit' });
    console.log('✅ Prisma client generated successfully!');
    return true;
  } catch (error) {
    console.error('❌ Failed to generate Prisma client:', error.message);
    return false;
  }
}

// Main execution
if (require.main === module) {
  const args = process.argv.slice(2);
  
  if (args.includes('--complete')) {
    performCompleteSetup().then(success => {
      if (success) {
        console.log('\n✅ Complete Neon PostgreSQL setup completed!');
        showNextSteps();
      } else {
        console.log('\n❌ Complete Neon PostgreSQL setup failed!');
        process.exit(1);
      }
    });
  } else if (args.includes('--generate-client')) {
    if (checkPrismaInstallation()) {
      generatePrismaClient();
    } else {
      console.error('❌ Prisma is not installed. Please run "npm install" first.');
      process.exit(1);
    }
  } else {
    console.log('Setting up Neon PostgreSQL configuration...\n');
    
    if (setupNeonEnvironment()) {
      console.log('\n✅ Neon PostgreSQL setup completed!');
      showNextSteps();
    } else {
      console.log('\n❌ Neon PostgreSQL setup failed!');
      process.exit(1);
    }
  }
}

module.exports = { setupNeonEnvironment, performCompleteSetup, generatePrismaClient };
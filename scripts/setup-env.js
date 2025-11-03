#!/usr/bin/env node

/**
 * Environment Setup Script for Beautcia
 * 
 * This script helps set up the environment configuration for different deployment scenarios.
 */

const fs = require('fs');
const path = require('path');

console.log('Beautcia Environment Setup');
console.log('========================\n');

const args = process.argv.slice(2);
const envType = args[0];

if (!envType) {
  console.log('Usage: node scripts/setup-env.js [development|production]\n');
  console.log('Options:');
  console.log('  development  - Set up for local SQLite development');
  console.log('  production   - Set up for Aiven PostgreSQL production\n');
  process.exit(1);
}

const envFiles = {
  development: '.env.development',
  production: '.env'
};

const targetFile = envFiles[envType];

if (!targetFile) {
  console.log('Invalid environment type. Use "development" or "production".\n');
  process.exit(1);
}

const sourcePath = path.join(__dirname, '..', targetFile);
const destPath = path.join(__dirname, '..', '.env.local');

try {
  if (fs.existsSync(sourcePath)) {
    fs.copyFileSync(sourcePath, destPath);
    console.log(`✅ Environment configured for ${envType}`);
    console.log(`Copied ${targetFile} to .env.local\n`);
    
    if (envType === 'development') {
      console.log('Next steps for development:');
      console.log('1. Run database initialization:');
      console.log('   npm run init-db\n');
      console.log('2. Start the development server:');
      console.log('   npm run start:dev\n');
    } else {
      console.log('Next steps for production:');
      console.log('1. Update .env.local with your Aiven PostgreSQL credentials');
      console.log('2. Run database initialization:');
      console.log('   npm run init-db\n');
      console.log('3. Build and start the production server:');
      console.log('   npm run build');
      console.log('   npm run start:prod\n');
    }
  } else {
    console.log(`❌ Source file ${targetFile} not found.`);
    process.exit(1);
  }
} catch (error) {
  console.log(`❌ Failed to set up environment: ${error.message}`);
  process.exit(1);
}
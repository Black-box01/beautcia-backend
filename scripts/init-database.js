#!/usr/bin/env node

/**
 * Database Initialization Script for Beautcia
 * 
 * This script helps initialize the database by running Prisma migrations
 * and generating the Prisma client.
 */

const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

console.log('Beautcia Database Initialization');
console.log('===============================\n');

// Determine the correct npx command based on the operating system
const isWindows = os.platform() === 'win32';

// Check if we're using SQLite (development) or PostgreSQL (production)
const envPath = path.join(__dirname, '..', '.env');
let envContent = '';
try {
  envContent = fs.readFileSync(envPath, 'utf8');
} catch (error) {
  console.error('❌ Could not read .env file');
  process.exit(1);
}

const isSQLite = envContent.includes('DATABASE_URL="file:./dev.db"') && !envContent.includes('neon.tech');

async function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const fullCommand = isWindows ? `${command}.cmd` : command;
    const commandString = `${fullCommand} ${args.join(' ')}`;
    
    console.log(`Running: ${commandString}`);
    
    // Use shell execution on Windows for better compatibility
    const child = spawn(commandString, {
      stdio: 'inherit',
      cwd: path.join(__dirname, '..'),
      shell: true,
      ...options
    });
    
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Command failed with exit code ${code}`));
      }
    });
    
    child.on('error', (error) => {
      reject(error);
    });
  });
}

async function initializeDatabase() {
  const schemaPath = path.join(__dirname, '..', 'prisma', 'schema.prisma');
  let originalSchema = '';
  
  try {
    // Read the original schema
    originalSchema = fs.readFileSync(schemaPath, 'utf8');
    
    // If using SQLite, temporarily modify the schema
    if (isSQLite) {
      console.log('🔧 Configuring schema for SQLite development...');
      let modifiedSchema = originalSchema.replace(
        'provider = "postgresql"',
        'provider = "sqlite"'
      );
      modifiedSchema = modifiedSchema.replace(
        'url      = env("DATABASE_URL")',
        'url      = "file:./dev.db"'
      );
      
      // Write the modified schema
      fs.writeFileSync(schemaPath, modifiedSchema);
    }
    
    console.log('1. Generating Prisma client...');
    await runCommand('npx', ['prisma', 'generate']);
    
    console.log('\n2. Running database migrations...');
    await runCommand('npx', ['prisma', 'migrate', 'dev', '--name', 'init']);
    
    console.log('\n✅ Database initialization completed successfully!');
    console.log('\nNext steps:');
    console.log('- Run `npm run start:dev` to start the development server');
    
  } catch (error) {
    console.error('\n❌ Database initialization failed:');
    console.error(error.message);
    
    if (error.message.includes('prisma')) {
      console.log('\n💡 Tip: Make sure Prisma CLI is installed:');
      console.log('   npm install prisma --save-dev');
    }
    
    // Additional help for Windows users
    if (isWindows) {
      console.log('\n💡 Windows Tip: If you continue to have issues, try running:');
      console.log('   npm install -g prisma');
      console.log('   npx prisma generate');
      console.log('   npx prisma migrate dev --name init');
    }
  } finally {
    // Restore the original schema if we modified it
    if (isSQLite && originalSchema) {
      console.log('\n🔧 Restoring original schema...');
      fs.writeFileSync(schemaPath, originalSchema);
    }
  }
}

// Check if this script is being run directly
if (require.main === module) {
  initializeDatabase();
}

module.exports = { initializeDatabase };
#!/usr/bin/env node

/**
 * Database Initialization Script for Beautcia
 * 
 * This script helps initialize the database by running Prisma migrations
 * and generating the Prisma client.
 */

const { spawn } = require('child_process');
const path = require('path');

console.log('Beautcia Database Initialization');
console.log('===============================\n');

async function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    console.log(`Running: ${command} ${args.join(' ')}`);
    
    const child = spawn(command, args, {
      stdio: 'inherit',
      cwd: path.join(__dirname, '..'),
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
  try {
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
  }
}

// Check if this script is being run directly
if (require.main === module) {
  initializeDatabase();
}

module.exports = { initializeDatabase };
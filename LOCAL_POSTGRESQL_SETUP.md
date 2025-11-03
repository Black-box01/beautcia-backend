# Local PostgreSQL Setup Guide

This guide explains how to set up a local PostgreSQL database for development with the Beautcia backend application.

## Prerequisites

1. PostgreSQL installed on your local machine
2. Node.js and npm installed
3. PostgreSQL client tools (psql or pgAdmin)

## Installing PostgreSQL

### Windows

1. Download PostgreSQL from https://www.postgresql.org/download/windows/
2. Run the installer and follow the setup wizard
3. Note the password you set for the `postgres` user
4. Add PostgreSQL bin directory to your PATH environment variable

### macOS

Using Homebrew:
```bash
brew install postgresql
brew services start postgresql
```

### Linux (Ubuntu/Debian)

```bash
sudo apt update
sudo apt install postgresql postgresql-contrib
sudo systemctl start postgresql.service
```

## Setting up the Database

### 1. Create Database User

Connect to PostgreSQL as the default superuser:
```bash
# Windows
psql -U postgres

# macOS/Linux
sudo -u postgres psql
```

Create a user for the application:
```sql
CREATE USER beautcia_user WITH PASSWORD 'beautcia_password';
ALTER USER beautcia_user CREATEDB;
\q
```

### 2. Create Database

Create a database for the application:
```bash
# Windows
createdb -U postgres beautcia_dev

# macOS/Linux
sudo -u postgres createdb beautcia_dev
```

Grant privileges to your user:
```bash
# Connect to the database
psql -U postgres beautcia_dev

# Grant privileges
GRANT ALL PRIVILEGES ON DATABASE beautcia_dev TO beautcia_user;
\q
```

### 3. Update Environment Variables

In your `.env` file, update the DATABASE_URL:
```
DATABASE_URL="postgresql://beautcia_user:beautcia_password@localhost:5432/beautcia_dev?schema=public"
```

### 4. Test Connection

Test your connection:
```bash
psql "postgresql://beautcia_user:beautcia_password@localhost:5432/beautcia_dev"
```

If successful, you should see a PostgreSQL prompt.

## Initializing the Database Schema

### Option 1: Using Prisma (Recommended)

Run the Prisma migration to set up your database schema:
```bash
npm run init-db
```

### Option 2: Manual Migration

Generate Prisma client:
```bash
npx prisma generate
```

Run migrations:
```bash
npx prisma migrate dev --name init
```

## Database Management Tools

### pgAdmin (Recommended for GUI)

1. Download from https://www.pgadmin.org/
2. Install and launch pgAdmin
3. Add a new server connection:
   - Host: localhost
   - Port: 5432
   - Username: beautcia_user
   - Password: beautcia_password
   - Database: beautcia_dev

### psql CLI

Common psql commands:
```bash
# Connect to database
psql -U beautcia_user -d beautcia_dev

# List databases
\l

# List tables
\dt

# Describe table
\d table_name

# Quit
\q
```

## Troubleshooting

### Common Issues

1. **Connection refused**: PostgreSQL service may not be running
   - Windows: Check Windows Services for "postgresql"
   - macOS: `brew services start postgresql`
   - Linux: `sudo systemctl start postgresql.service`

2. **Authentication failed**: Check username and password
   - Reset password: `ALTER USER beautcia_user PASSWORD 'new_password';`

3. **Database does not exist**: Create the database as shown above

4. **Permission denied**: Grant proper privileges to your user

### Port Conflicts

PostgreSQL default port is 5432. If this port is in use:
1. Check what's using the port: `netstat -an | grep 5432`
2. Change PostgreSQL port in `postgresql.conf`
3. Update your DATABASE_URL accordingly

## Useful Commands

### Start/Stop PostgreSQL Service

Windows:
```cmd
# Start
net start postgresql-x64-13

# Stop
net stop postgresql-x64-13
```

macOS (Homebrew):
```bash
# Start
brew services start postgresql

# Stop
brew services stop postgresql
```

Linux:
```bash
# Start
sudo systemctl start postgresql.service

# Stop
sudo systemctl stop postgresql.service
```

## Backup and Restore

### Backup
```bash
pg_dump -U beautcia_user -d beautcia_dev > beautcia_backup.sql
```

### Restore
```bash
psql -U beautcia_user -d beautcia_dev < beautcia_backup.sql
```

## Development Workflow

1. Start PostgreSQL service
2. Update `.env` with correct DATABASE_URL
3. Run `npm run init-db` to initialize schema
4. Start the application with `npm run start:dev`

## Resetting the Database

To completely reset your database during development:
```bash
# Drop database
dropdb -U postgres beautcia_dev

# Recreate database
createdb -U postgres beautcia_dev

# Grant privileges
psql -U postgres beautcia_dev -c "GRANT ALL PRIVILEGES ON DATABASE beautcia_dev TO beautcia_user;"

# Run migrations
npm run init-db
```
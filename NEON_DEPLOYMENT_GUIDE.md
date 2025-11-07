# Neon PostgreSQL Deployment Guide

This guide explains how to deploy the Beautcia backend using Neon PostgreSQL as the database.

## Overview

The Beautcia backend is configured to work with PostgreSQL databases. This guide specifically covers deployment using Neon, a serverless PostgreSQL platform.

## Prerequisites

1. Node.js (version 18 or higher)
2. A Neon account (sign up at https://neon.tech)
3. This repository cloned locally

## Setup Instructions

### 1. Create a Neon Project

1. Sign up or log in to Neon
2. Create a new project
3. Note down your connection details:
   - Host
   - Username
   - Password
   - Database name

### 2. Configure Environment Variables

Run the setup script to configure your environment for Neon:

```bash
npm run setup-neon
```

This will:
- Copy the [.env.neon](file:///c:/Users/Black-Box/Documents/build/beautcia/beautcia-backend/.env.neon) file to [.env.local](file:///c:/Users/Black-Box/Documents/build/beautcia/beautcia-backend/.env.local)
- Prepare your environment for Neon deployment

### 3. Update Database Connection

Edit the [.env.local](file:///c:/Users/Black-Box/Documents/build/beautcia/beautcia-backend/.env.local) file and replace the DATABASE_URL with your actual Neon connection string:

```env
DATABASE_URL="postgresql://[username]:[password]@[neon-host].neon.tech:5432/[database-name]?sslmode=require"
```

Example:
```env
DATABASE_URL="postgresql://user123:abc123xyz@ep-silent-rain-123456.us-east-2.aws.neon.tech:5432/neondb?sslmode=require"
```

### 4. Install Dependencies

```bash
npm install
```

### 5. Generate Prisma Client

```bash
npx prisma generate
```

### 6. Run Database Migrations

```bash
npx prisma migrate deploy
```

### 7. Start the Application

```bash
npm run start
```

Or for development:
```bash
npm run start:dev
```

## Environment Configuration Files

- [.env](file:///c:/Users/Black-Box/Documents/build/beautcia/beautcia-backend/.env): Default configuration (currently set for local PostgreSQL)
- [.env.development](file:///c:/Users/Black-Box/Documents/build/beautcia/beautcia-backend/.env.development): Development configuration
- [.env.local](file:///c:/Users/Black-Box/Documents/build/beautcia/beautcia-backend/.env.local): Local overrides (gitignored)
- [.env.neon](file:///c:/Users/Black-Box/Documents/build/beautcia/beautcia-backend/.env.neon): Neon PostgreSQL configuration template

## Security Considerations

1. Never commit actual database credentials to version control
2. Use environment variables for all sensitive configuration
3. Rotate passwords regularly
4. Use strong, unique passwords
5. Enable SSL connections (sslmode=require is already configured)

## Troubleshooting

### Common Issues

1. **Connection timeout**: Ensure your Neon database is active and the connection string is correct
2. **Authentication failed**: Verify username and password
3. **SSL required**: Ensure `sslmode=require` is in your connection string
4. **Prisma schema mismatch**: Run `npx prisma generate` after any schema changes

### Checking Database Connection

You can verify your database connection using Prisma Studio:

```bash
npx prisma studio
```

### Resetting the Database

To reset your database (⚠️ This will delete all data):

```bash
npx prisma migrate reset
```

## Deployment to Production

When deploying to production:

1. Set the NODE_ENV environment variable to "production"
2. Use the production Neon branch
3. Ensure all environment variables are properly set
4. Consider using connection pooling for high-traffic applications

## Additional Resources

- [Neon Documentation](https://neon.tech/docs)
- [Prisma Documentation](https://www.prisma.io/docs)
- [NestJS Documentation](https://docs.nestjs.com)

For any issues with this setup, please refer to the [NEON_POSTGRESQL_SETUP.md](file:///c:/Users/Black-Box/Documents/build/beautcia/beautcia-backend/NEON_POSTGRESQL_SETUP.md) file for more detailed instructions.
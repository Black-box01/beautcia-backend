# Beautcia Backend Setup Guide

This document provides instructions for setting up and running the Beautcia backend application.

## Prerequisites

- Node.js (version 14 or higher)
- npm (version 6 or higher)
- PostgreSQL database (Neon PostgreSQL recommended)

## Configuration

1. Update the `.env` file with your actual configuration values:
   - `DATABASE_URL`: Your PostgreSQL connection string
   - `JWT_SECRET`: A strong secret key for JWT token generation
   - Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET)
   - Email service configuration (EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASS, EMAIL_FROM)

## Installation Steps

1. Install dependencies:
   ```bash
   npm install
   ```

2. Generate the Prisma client:
   ```bash
   npx prisma generate
   ```

3. Run database migrations:
   ```bash
   npx prisma migrate dev --name init
   ```

4. Build the application:
   ```bash
   npm run build
   ```

5. Start the development server:
   ```bash
   npm run start:dev
   ```

The backend server will start on port 3001 by default (http://localhost:3001).

## Production Deployment

For production deployment:

1. Build the application:
   ```bash
   npm run build
   ```

2. Start the production server:
   ```bash
   npm run start:prod
   ```

## Database Schema Changes

If you make changes to the Prisma schema:

1. Update the schema in `prisma/schema.prisma`
2. Create a new migration:
   ```bash
   npx prisma migrate dev --name migration_name
   ```
3. Regenerate the Prisma client:
   ```bash
   npx prisma generate
   ```

## Environment Variables

The application requires the following environment variables:

- `DATABASE_URL`: PostgreSQL database connection string
- `JWT_SECRET`: Secret for JWT token signing
- `CLOUDINARY_CLOUD_NAME`: Cloudinary cloud name
- `CLOUDINARY_API_KEY`: Cloudinary API key
- `CLOUDINARY_API_SECRET`: Cloudinary API secret
- `FRONTEND_URL`: Frontend application URL for CORS
- Email configuration variables for nodemailer

## API Endpoints

The backend exposes RESTful API endpoints for:

- Authentication (registration, login, password reset)
- User management (profile retrieval and update)
- Service management (CRUD operations for beauty services)
- Booking management (CRUD operations for appointments)
- Cloudinary integration (image upload and deletion)
- Email service (sending notifications)

## Troubleshooting

If you encounter issues:

1. Ensure all environment variables are properly set
2. Verify the database connection string is correct
3. Check that the Prisma client has been generated
4. Confirm that database migrations have been applied
# Neon PostgreSQL Deployment Guide

This guide provides step-by-step instructions for deploying the Beautcia backend with Neon PostgreSQL.

## Prerequisites

1. Node.js and npm installed
2. A Neon account (sign up at https://neon.tech)
3. Git installed

## Deployment Steps

### 1. Configure Environment Variables

The project includes a `.env.neon` file with a sample Neon PostgreSQL connection string. You need to:

1. Create a Neon project at https://neon.tech
2. Obtain your connection string from the Neon dashboard
3. Update the `DATABASE_URL` in `.env.neon` with your actual connection string

### 2. Set Up the Database

Run the following commands to set up your Neon PostgreSQL database:

```bash
# Set up the Neon environment
npm run setup-neon

# Generate Prisma client for PostgreSQL
npx prisma generate

# Deploy database migrations to Neon
npx prisma migrate deploy
```

### 3. Deploy the Application

You can deploy the application using various platforms:

#### Option 1: Deploy with Vercel

1. Push your code to a GitHub repository
2. Connect the repository to Vercel
3. Set the environment variables in Vercel dashboard
4. Vercel will automatically detect and deploy the NestJS application

#### Option 2: Deploy with Render

1. Create a new Web Service on Render
2. Connect your GitHub repository
3. Set the build command to `npm run build`
4. Set the start command to `npm run start:prod`
5. Add environment variables in the Render dashboard

#### Option 3: Deploy with Railway

1. Create a new project on Railway
2. Connect your GitHub repository
3. Railway will automatically detect and deploy the NestJS application
4. Add environment variables in the Railway dashboard

### 4. Environment Variables Required

Make sure to set the following environment variables in your deployment platform:

```env
# Neon PostgreSQL Connection
DATABASE_URL=your_neon_postgresql_connection_string

# JWT Configuration
JWT_SECRET=your_jwt_secret_key

# Frontend URL (for CORS)
FRONTEND_URL=your_frontend_url

# Email configuration (if using email features)
EMAIL_HOST=smtp.resend.com
EMAIL_PORT=465
EMAIL_SECURE=false
EMAIL_USER=your_email_user
EMAIL_PASS=your_email_password
EMAIL_FROM=your_email_from_address
```

## Testing the Deployment

After deployment, you can test the API endpoints:

1. Register a new user: `POST /auth/register`
2. Login: `POST /auth/login`
3. Access protected routes with the JWT token

## Troubleshooting

### Common Issues

1. **Database Connection Errors**: 
   - Ensure your Neon connection string is correct
   - Check that your Neon project is active
   - Verify environment variables are properly set

2. **Migration Errors**:
   - Run `npx prisma migrate deploy` to apply migrations
   - Check that the database schema matches your Prisma schema

3. **CORS Issues**:
   - Verify `FRONTEND_URL` environment variable is set correctly
   - Check that the frontend URL matches your actual frontend deployment

### Support

For additional help, refer to:
- [Neon Documentation](https://neon.tech/docs)
- [Prisma Documentation](https://www.prisma.io/docs)
- [NestJS Documentation](https://docs.nestjs.com)
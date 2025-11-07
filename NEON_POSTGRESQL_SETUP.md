# Neon PostgreSQL Setup for Beautcia Backend

This document provides instructions for setting up Neon PostgreSQL for the Beautcia backend, including all necessary tables, fields, sessions, authentication, and authorization.

## Prerequisites

1. A Neon account (sign up at https://neon.tech)
2. Node.js and npm installed
3. PostgreSQL client tools

## Database Schema

The complete SQL schema is available in [NEON_SCHEMA.sql](NEON_SCHEMA.sql) which includes:

1. **Core Tables**:
   - Users
   - Businesses
   - Staff
   - Services
   - Bookings
   - Messages
   - Reviews

2. **Authentication & Authorization Tables**:
   - OAuthProvider (for Google and Apple authentication)
   - VerificationToken (for email verification and password reset)
   - Session (for session management)

3. **Relationships**:
   - All foreign key relationships properly defined
   - Indexes for performance optimization
   - Triggers for automatic timestamp updates

## Environment Variables

Create a `.env.neon` file in the backend root with the following variables:

```env
# Neon PostgreSQL Connection
DATABASE_URL=your_neon_postgresql_connection_string

# JWT Configuration
JWT_SECRET=your_jwt_secret_key
JWT_EXPIRES_IN=1d

# Frontend URL (for OAuth redirects)
FRONTEND_URL=http://localhost:8081

# Google OAuth Configuration
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback

# Apple OAuth Configuration
APPLE_CLIENT_ID=your_apple_client_id
APPLE_TEAM_ID=your_apple_team_id
APPLE_KEY_ID=your_apple_key_id
APPLE_PRIVATE_KEY=your_apple_private_key
APPLE_CALLBACK_URL=http://localhost:3000/auth/apple/callback
```

## Setup Instructions

### Quick Setup (Recommended)

1. Run the complete setup script:
   ```bash
   npm run deploy-neon
   ```

### Manual Setup

1. Run the setup script:
   ```bash
   node scripts/setup-neon.js
   ```

2. Apply the database schema:
   ```bash
   npx prisma db push
   ```

3. Generate Prisma client:
   ```bash
   npx prisma generate
   ```

4. Run database migrations:
   ```bash
   npx prisma migrate deploy
   ```

## OAuth Provider Setup

### Google OAuth
1. Go to the [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the Google+ API
4. Create OAuth 2.0 credentials
5. Add your callback URL to the authorized redirect URIs
6. Update your environment variables with the client ID and secret

### Apple OAuth
1. Go to the [Apple Developer Portal](https://developer.apple.com/account/)
2. Create a new App ID with Sign in with Apple enabled
3. Create a Services ID for your app
4. Generate a private key for your Services ID
5. Update your environment variables with the Apple credentials

## Testing the Setup

1. Start the backend server:
   ```bash
   npm run start
   ```

2. Test the authentication endpoints:
   - `/auth/register` - User registration
   - `/auth/login` - User login
   - `/auth/google` - Google OAuth login
   - `/auth/apple` - Apple OAuth login

3. Verify database connections and table creation through Neon dashboard

## Troubleshooting

- Ensure all environment variables are correctly set
- Check Neon connection string format
- Verify OAuth callback URLs match your configuration
- Confirm Prisma client generation was successful

## Deployment Options

### Vercel Deployment

1. Push your code to a GitHub repository
2. Connect the repository to Vercel
3. Set the environment variables in Vercel dashboard
4. Vercel will automatically detect and deploy the NestJS application

### Render Deployment

1. Create a new Web Service on Render
2. Connect your GitHub repository
3. Set the build command to `npm run build`
4. Set the start command to `npm run start:prod`
5. Add environment variables in the Render dashboard

### Railway Deployment

1. Create a new project on Railway
2. Connect your GitHub repository
3. Railway will automatically detect and deploy the NestJS application
4. Add environment variables in the Railway dashboard
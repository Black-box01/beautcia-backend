# OAuth Implementation for Beautcia

This document describes the implementation of Google and Apple OAuth authentication for the Beautcia application.

## Backend Implementation

### 1. Database Schema Updates

Added the `OAuthProvider` model to the Prisma schema to store OAuth provider information:

```prisma
model OAuthProvider {
  id          String   @id @default(cuid())
  userId      String
  provider    String   // 'google' or 'apple'
  providerId  String   // ID from the provider
  accessToken String?
  refreshToken String?
  expiresAt   DateTime?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  user        User     @relation(fields: [userId], references: [id])

  @@unique([userId, provider])
  @@index([providerId])
}
```

### 2. Authentication Service Updates

Extended the `AuthService` with new methods for OAuth:

- `findUserByOAuthProvider`: Find a user by OAuth provider and provider ID
- `findUserByEmail`: Find a user by email
- `createOAuthUser`: Create a new user from OAuth data
- `linkOAuthAccount`: Link an existing user to an OAuth provider
- `updateOAuthTokens`: Update OAuth tokens for a user
- `generateJwtToken`: Generate a JWT token for a user

### 3. OAuth Strategies

Created two new Passport strategies:

#### Google Strategy
- File: `src/auth/strategies/google.strategy.ts`
- Uses `passport-google-oauth20`
- Handles Google OAuth authentication flow
- Creates new users or links existing users to Google accounts

#### Apple Strategy
- File: `src/auth/strategies/apple.strategy.ts`
- Uses `passport-apple`
- Handles Apple OAuth authentication flow
- Creates new users or links existing users to Apple accounts

### 4. Authentication Controller Updates

Added new endpoints to `AuthController`:

- `GET /auth/google`: Initiate Google OAuth flow
- `GET /auth/google/callback`: Handle Google OAuth callback
- `GET /auth/apple`: Initiate Apple OAuth flow
- `GET /auth/apple/callback`: Handle Apple OAuth callback

### 5. Authentication Module Updates

Updated `AuthModule` to include the new strategies:

- Added `GoogleStrategy` and `AppleStrategy` to providers
- Exported the new strategies for use in other modules

## Frontend Implementation

### 1. Login Screen Updates

Modified `app/(auth)/login.tsx` to include Google and Apple login buttons:

- Added `handleGoogleLogin` function to initiate Google OAuth
- Added `handleAppleLogin` function to initiate Apple OAuth
- Added onPress handlers to social buttons

### 2. Register Screen Updates

Modified `app/(auth)/register.tsx` to include Google and Apple registration buttons:

- Added `handleGoogleRegister` function to initiate Google OAuth registration
- Added `handleAppleRegister` function to initiate Apple OAuth registration
- Added onPress handlers to social buttons

### 3. OAuth Callback Handler

Created `app/(auth)/oauth-callback.tsx` to handle OAuth callbacks:

- Parses token and provider from URL parameters
- Uses `AuthService.handleOAuthLogin` to process the OAuth login
- Redirects to the main app after successful authentication

### 4. Authentication Service Updates

Extended `AuthService` with a new method:

- `handleOAuthLogin`: Process OAuth login with provided token

### 5. Authentication Context Updates

Extended `AuthContext` with a new method:

- `handleOAuthLogin`: Handle OAuth login through the context

## Environment Variables

The following environment variables are required for OAuth functionality:

```env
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

# Frontend URL (for OAuth redirects)
FRONTEND_URL=http://localhost:8081
```

## Setup Instructions

1. Install required dependencies:
   ```bash
   npm install passport passport-google-oauth20 passport-apple
   ```

2. Configure environment variables with your OAuth provider credentials

3. Generate Prisma client:
   ```bash
   npx prisma generate
   ```

4. Start the backend server:
   ```bash
   npm run start
   ```

## Testing OAuth Flow

1. Click on Google or Apple login button on the login or register screen
2. You will be redirected to the OAuth provider's authentication page
3. After successful authentication, you will be redirected back to the app
4. The OAuth callback handler will process the authentication and redirect to the main app

## Security Considerations

- OAuth tokens are securely stored and updated
- User data is properly validated before creating accounts
- Sessions are managed through JWT tokens
- Proper error handling for failed OAuth attempts
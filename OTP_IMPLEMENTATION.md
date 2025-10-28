# OTP Implementation in Beautcia Backend

This document describes the implementation of the One-Time Password (OTP) verification system in the Beautcia backend.

## Overview

The OTP system is used for email verification during user registration. It generates a 6-digit numeric code that expires after 10 minutes and sends it to the user's email address.

## Implementation Details

### OTP Generation

The OTP is generated as a 6-digit numeric code using the following approach:
```javascript
const token = String(Math.floor(100000 + Math.random() * 900000));
```

This ensures:
- The code is always 6 digits (ranging from 100000 to 999999)
- Each code is randomly generated for security

### Expiration Time

The OTP expires 10 minutes after generation:
```javascript
const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
```

### Database Storage

The OTP is stored in the `VerificationToken` table with the following fields:
- `userId`: References the user who requested the OTP
- `token`: The 6-digit OTP code
- `type`: Set to 'email_verification' for email verification OTPs
- `expiresAt`: The timestamp when the OTP expires
- `used`: Boolean flag indicating if the OTP has been used
- `createdAt`: The timestamp when the OTP was created

### Email Delivery

The OTP is sent via email using the Nodemailer service with:
- A clear subject line: "Your Beautcia Verification Code"
- A well-formatted HTML email body that includes:
  - A greeting with the user's name
  - Clear instructions on how to use the code
  - The OTP code in a prominent display format
  - Information about the expiration time
  - A note about what to do if the user didn't request the code

### Verification Process

When a user submits an OTP for verification:
1. The system checks if the user exists
2. It looks for a matching verification token record that:
   - Belongs to the user
   - Matches the provided token
   - Is of type 'email_verification'
   - Has not been used yet
3. It verifies the token hasn't expired
4. If all checks pass:
   - The token is marked as used
   - The user's email is marked as verified
   - A success response is returned

## API Endpoints

### Send OTP
- **Endpoint**: POST `/auth/send-otp`
- **Body**: `{ "email": "user@example.com" }`
- **Response**: `{ "success": true }`

### Confirm OTP
- **Endpoint**: POST `/auth/confirm-otp`
- **Body**: `{ "email": "user@example.com", "token": "123456" }`
- **Response**: `{ "success": true }`

## Security Considerations

1. **OTP Length**: 6 digits provide a good balance between usability and security
2. **Expiration**: 10-minute expiration reduces the window of opportunity for attacks
3. **Single Use**: Each OTP can only be used once
4. **Rate Limiting**: The system should implement rate limiting to prevent brute force attacks (not yet implemented)
5. **Secure Storage**: OTPs are stored in the database with proper associations to users

## Error Handling

The system handles several error cases:
- User not found
- Invalid or expired token
- Already used token
- Database errors

## Future Improvements

1. **Rate Limiting**: Implement rate limiting on OTP requests per user
2. **Resend Limiting**: Limit the number of OTPs that can be sent to the same email in a time period
3. **Logging**: Add detailed logging for security monitoring
4. **Multiple Attempts**: Allow a limited number of verification attempts for the same OTP
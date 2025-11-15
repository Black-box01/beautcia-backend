# Beautcia Backend API Documentation

## Overview
This document provides documentation for the Beautcia backend API, which supports a many-to-many relationship between clients and businesses. The API is built with NestJS and uses Prisma ORM with SQLite.

## Authentication
All API endpoints (except authentication endpoints) require a valid JWT token in the Authorization header:
```
Authorization: Bearer <token>
```

## Data Models

### User
```prisma
model User {
  id              String     @id @default(cuid())
  email           String     @unique
  password        String
  isEmailVerified Boolean    @default(false)
  role            String     @default("client") // "client", "business", or "staff"
  name            String
  createdAt       DateTime   @default(now())
  updatedAt       DateTime   @updatedAt
  clientBookings  Booking[]  @relation("ClientBookings")
  sentMessages    Message[]  @relation("SentMessages")
  receivedMessages Message[] @relation("ReceivedMessages")
  reviews         Review[]   @relation("ClientReviews")
  verificationTokens VerificationToken[]
  business        Business?  @relation("OwnedBusiness")
  staffProfile    Staff?     @relation("StaffProfile")
}
```

### Business
```prisma
model Business {
  id              String     @id @default(cuid())
  name            String
  description     String?
  address         String?
  phone           String?
  email           String?
  website         String?
  openingHours    String?
  location        String?
  rating          Float?     @default(0)
  reviewCount     Int?       @default(0)
  createdAt       DateTime   @default(now())
  updatedAt       DateTime   @updatedAt
  owner           User       @relation("OwnedBusiness", fields: [ownerId], references: [id])
  ownerId         String     @unique
  services        Service[]
  staff           Staff[]
  bookings        Booking[]
  reviews         Review[]
}
```

### Staff
```prisma
model Staff {
  id              String     @id @default(cuid())
  name            String
  title           String?
  specialization  String?
  experience      String?
  rating          Float?     @default(0)
  reviewCount     Int?       @default(0)
  isAvailable     Boolean    @default(true)
  createdAt       DateTime   @default(now())
  updatedAt       DateTime   @updatedAt
  business        Business   @relation(fields: [businessId], references: [id])
  businessId      String
  user            User?      @relation("StaffProfile", fields: [userId], references: [id])
  userId          String?    @unique
  staffBookings   Booking[]  @relation("StaffBookings")
}
```

### Service
```prisma
model Service {
  id              String   @id @default(cuid())
  name            String
  description     String?
  category        String
  price           Float
  duration        Int?     // in minutes
  imageUrl        String?  // URL for service image
  onSitePrice     Float?   // Price for in-store/on-site service
  homeServicePrice Float?  // Price for home service
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
  business        Business @relation(fields: [businessId], references: [id])
  businessId      String
  bookings        Booking[]
  reviews         Review[]
}
```

### Booking
```prisma
model Booking {
  id          String   @id @default(cuid())
  date        DateTime
  status      String   @default("pending") // "pending", "confirmed", "completed", "cancelled"
  notes       String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  client      User     @relation("ClientBookings", fields: [clientId], references: [id])
  clientId    String
  service     Service  @relation(fields: [serviceId], references: [id])
  serviceId   String
  business    Business @relation(fields: [businessId], references: [id])
  businessId  String
  staff       Staff?   @relation("StaffBookings", fields: [staffId], references: [id])
  staffId     String?
}
```

### Review
```prisma
model Review {
  id         String   @id @default(cuid())
  rating     Int      // 1-5
  comment    String?
  timestamp  DateTime @default(now())
  client     User     @relation("ClientReviews", fields: [clientId], references: [id])
  clientId   String
  business   Business @relation(fields: [businessId], references: [id])
  businessId String
  service    Service? @relation(fields: [serviceId], references: [id])
  serviceId  String?
}
```

### Message
```prisma
model Message {
  id         String   @id @default(cuid())
  content    String
  timestamp  DateTime @default(now())
  isRead     Boolean  @default(false)
  sender     User     @relation("SentMessages", fields: [senderId], references: [id])
  senderId   String
  receiver   User     @relation("ReceivedMessages", fields: [receiverId], references: [id])
  receiverId String
}
```

## API Endpoints

### Authentication
- `POST /auth/register` - Register a new user
- `POST /auth/login` - Login user
- `POST /auth/forgot-password` - Request password reset
- `POST /auth/reset-password` - Reset password

### Users
- `GET /users/profile` - Get user profile
- `PUT /users/profile` - Update user profile
- `POST /users/business` - Create business profile (for business users)
- `PUT /users/business` - Update business profile (for business users)

### Businesses
- `GET /businesses` - Get all businesses
- `GET /businesses/:id` - Get a specific business
- `GET /businesses/my-business` - Get current user's business (for business owners)
- `GET /businesses/top-rated` - Get top-rated businesses
- `GET /businesses/search?q=:query` - Search businesses by query
- `GET /businesses/filter` - Filter businesses with multiple parameters
- `GET /businesses/category/:category` - Get businesses by service category

### Services
- `GET /services` - Get all services
- `GET /services/:id` - Get a specific service
- `GET /services/business/:businessId` - Get services for a business
- `GET /services/business/:businessId/search?q=:query` - Search services within a business
- `GET /services/filter` - Filter services with multiple parameters
- `POST /services/business/:businessId` - Create a new service (business owner only)
- `PUT /services/:id` - Update a service (business owner only)
- `DELETE /services/:id` - Delete a service (business owner only)

### Staff
- `GET /staff/business/:businessId` - Get all staff for a business
- `GET /staff/:id` - Get a specific staff member
- `POST /staff/business/:businessId` - Create a new staff member (business owner only)
- `PUT /staff/:id` - Update a staff member (business owner only)
- `DELETE /staff/:id` - Delete a staff member (business owner only)
- `POST /staff/:id/assign/:userId` - Assign a user to a staff member (business owner only)

### Bookings
- `GET /bookings/my-bookings` - Get all bookings for the current client
- `GET /bookings/business/:businessId` - Get all bookings for a business (business owner only)
- `GET /bookings/staff/:staffId` - Get all bookings for a staff member
- `GET /bookings/:id` - Get a specific booking
- `POST /bookings` - Create a new booking (client only)
- `PUT /bookings/:id` - Update a booking (business owner only)
- `PUT /bookings/:id/status` - Update booking status
- `DELETE /bookings/:id` - Delete a booking (business owner only)

### Reviews
- `GET /reviews/business/:businessId` - Get reviews for a business
- `GET /reviews/service/:serviceId` - Get reviews for a service
- `POST /reviews/business/:businessId` - Create a review for a business (clients only)
- `POST /reviews/service/:serviceId` - Create a review for a service (clients only)

### Messages
- `GET /messages` - Get user's messages
- `GET /messages/conversation/:userId` - Get conversation with a user
- `GET /messages/unread-count` - Get unread message count
- `POST /messages/send` - Send a message
- `POST /messages/:id/read` - Mark a message as read

### Uploads
- `POST /upload/image` - Upload an image

## WebSocket Events

### Messaging
- `sendMessage` - Send a message to a user
- `receiveMessage` - Receive a message from another user
- `joinRoom` - Join a chat room
- `leaveRoom` - Leave a chat room
- `sendRoomMessage` - Send a message to a room
- `receiveRoomMessage` - Receive a message from a room
- `userOnline` - Notification when a user comes online
- `userOffline` - Notification when a user goes offline

## Error Handling
The API uses standard HTTP status codes:
- `200` - Success
- `201` - Created
- `400` - Bad Request
- `401` - Unauthorized
- `403` - Forbidden
- `404` - Not Found
- `500` - Internal Server Error

Error responses follow this format:
```json
{
  "statusCode": 400,
  "message": "Error message",
  "error": "Bad Request"
}
```
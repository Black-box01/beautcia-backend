# Beautcia Backend Development Guide

This guide provides information about the Beautcia backend architecture and development workflows.

## Architecture Overview

The Beautcia backend is built with NestJS, a progressive Node.js framework. It follows a modular architecture with the following key modules:

1. **AuthModule**: Handles user authentication, registration, and JWT token management
2. **UserModule**: Manages user profiles and related operations
3. **ServiceModule**: Handles beauty service CRUD operations
4. **BookingModule**: Manages appointment bookings
5. **CloudinaryModule**: Integrates with Cloudinary for image uploads
6. **EmailModule**: Handles email sending through Nodemailer
7. **MessagingModule**: Provides real-time communication via WebSockets
8. **PrismaModule**: Configures and provides the Prisma database client

## Scripts

The following npm scripts are available for development:

### Setup and Verification
- `npm run setup`: Runs the setup verification script to check environment configuration
- `npm run verify-schema`: Verifies the Prisma schema and database connection

### Development
- `npm run start:dev`: Starts the development server with hot reloading
- `npm run start:debug`: Starts the development server with debug mode
- `npm run build`: Builds the application for production

### Database Management
- `npx prisma generate`: Generates the Prisma client
- `npx prisma migrate dev --name migration_name`: Creates and runs a new migration
- `npx prisma studio`: Opens Prisma Studio for database browsing

### Testing
- `npm run test`: Runs unit tests
- `npm run test:watch`: Runs tests in watch mode
- `npm run test:cov`: Runs tests with coverage report
- `npm run test:e2e`: Runs end-to-end tests

### Code Quality
- `npm run lint`: Runs ESLint
- `npm run format`: Formats code with Prettier

## Environment Variables

The application requires several environment variables to be set in a `.env` file. Refer to the `.env` file for the complete list.

## Database

The application uses PostgreSQL through Prisma ORM. The schema is defined in `prisma/schema.prisma`.

## API Endpoints

The backend exposes the following RESTful API endpoints:

### Authentication
- POST `/auth/register`: User registration
- POST `/auth/login`: User login
- POST `/auth/forgot-password`: Password reset request
- POST `/auth/reset-password`: Password reset

### Users
- GET `/users/profile`: Get user profile
- PUT `/users/profile`: Update user profile

### Services
- GET `/services`: List all services
- POST `/services`: Create a new service (business role required)
- GET `/services/:id`: Get a specific service
- PUT `/services/:id`: Update a service (business role required)
- DELETE `/services/:id`: Delete a service (business role required)

### Bookings
- GET `/bookings`: List user bookings
- POST `/bookings`: Create a new booking
- GET `/bookings/:id`: Get a specific booking
- PUT `/bookings/:id`: Update a booking
- DELETE `/bookings/:id`: Delete a booking

## Development Workflow

1. **Initial Setup**:
   ```bash
   npm install
   npm run setup
   ```

2. **Database Setup**:
   ```bash
   npx prisma generate
   npx prisma migrate dev --name init
   ```

3. **Development Server**:
   ```bash
   npm run start:dev
   ```

4. **Testing**:
   ```bash
   npm run test
   ```

## Adding New Features

To add new features:

1. Create a new module using NestJS CLI or manually
2. Define the required entities in the Prisma schema
3. Create migrations for schema changes
4. Implement the service and controller logic
5. Add appropriate tests
6. Update documentation

## Troubleshooting

### Database Connection Issues
- Verify the DATABASE_URL in your .env file
- Ensure your PostgreSQL server is running
- Check firewall settings if using a remote database

### Authentication Issues
- Verify JWT_SECRET is set correctly
- Check that tokens are being generated and validated properly

### Email Issues
- Verify all email configuration variables are set
- Check SMTP server settings
- Ensure the email account has proper permissions

### File Upload Issues
- Verify Cloudinary credentials
- Check network connectivity to Cloudinary
- Ensure file size limits are appropriate
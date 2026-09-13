-- SQL Schema for Beautcia Project - Neon PostgreSQL

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table
CREATE TABLE "User" (
    id TEXT PRIMARY KEY DEFAULT 'user_' || uuid_generate_v4(),
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    isEmailVerified BOOLEAN DEFAULT false,
    role TEXT DEFAULT 'client', -- 'client' or 'business'
    name TEXT NOT NULL,
    balance FLOAT DEFAULT 0, -- Add balance field for client refunds
    pushToken TEXT, -- Add push token field for push notifications
    "profileImageUrl" TEXT, -- Add profile image URL field
    address TEXT, -- Add address field for user addresses
    "phoneNumber" TEXT, -- Add phone number field for user phone numbers
    "state" TEXT, -- Add state field
    "city" TEXT, -- Add city field
    createdAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updatedAt TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for User table
CREATE INDEX idx_user_email ON "User"(email);
CREATE INDEX idx_user_role ON "User"(role);
CREATE INDEX idx_user_address ON "User"(address);

-- Businesses table
CREATE TABLE "Business" (
    id TEXT PRIMARY KEY DEFAULT 'business_' || uuid_generate_v4(),
    name TEXT NOT NULL,
    description TEXT,
    address TEXT,
    phone TEXT,
    email TEXT,
    website TEXT,
    "openingHours" TEXT,
    location TEXT,
    rating FLOAT DEFAULT 0,
    "reviewCount" INTEGER DEFAULT 0,
    balance FLOAT DEFAULT 0,
    "ownerId" TEXT UNIQUE NOT NULL,
    "profileImageUrl" TEXT, -- Add profile image URL field
    "serviceLocation" TEXT, -- Add service location field
    "serviceAreas" TEXT, -- Add service areas field
    "serviceArea" INTEGER DEFAULT 15, -- Add service area field
    "idType" TEXT, -- Add ID type field
    "idFrontUrl" TEXT, -- Add ID front URL field
    "idBackUrl" TEXT, -- Add ID back URL field
    "workDays" TEXT, -- Add work days field
    "workHours" TEXT, -- Add work hours field
    "accountName" TEXT, -- Add account name field
    "accountNumber" TEXT, -- Add account number field
    "bankName" TEXT, -- Add bank name field
    "city" TEXT, -- Add city field
    "state" TEXT, -- Add state field
    "zipCode" TEXT, -- Add zip code field
    "galleryImages" TEXT, -- Add gallery images field (JSON string)
    createdAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updatedAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY ("ownerId") REFERENCES "User"(id) ON DELETE CASCADE
);

-- Staff table
CREATE TABLE "Staff" (
    id TEXT PRIMARY KEY DEFAULT 'staff_' || uuid_generate_v4(),
    name TEXT NOT NULL,
    title TEXT,
    specialization TEXT,
    experience TEXT,
    rating FLOAT DEFAULT 0,
    "reviewCount" INTEGER DEFAULT 0,
    "isAvailable" BOOLEAN DEFAULT true,
    "businessId" TEXT NOT NULL,
    "userId" TEXT UNIQUE,
    "profileImageUrl" TEXT, -- Add profile image URL field
    createdAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updatedAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY ("businessId") REFERENCES "Business"(id) ON DELETE CASCADE,
    FOREIGN KEY ("userId") REFERENCES "User"(id) ON DELETE SET NULL
);

-- Services table
CREATE TABLE "Service" (
    id TEXT PRIMARY KEY DEFAULT 'service_' || uuid_generate_v4(),
    name TEXT NOT NULL,
    description TEXT,
    category TEXT NOT NULL,
    price FLOAT NOT NULL,
    duration INTEGER, -- in minutes
    "imageUrl" TEXT, -- Add image URL field
    "onSitePrice" FLOAT, -- Add on-site price field
    "homeServicePrice" FLOAT, -- Add home service price field
    "businessId" TEXT NOT NULL,
    createdAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updatedAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY ("businessId") REFERENCES "Business"(id) ON DELETE CASCADE
);

-- Bookings table
CREATE TABLE "Booking" (
    id TEXT PRIMARY KEY DEFAULT 'booking_' || uuid_generate_v4(),
    date TIMESTAMP WITH TIME ZONE NOT NULL,
    status TEXT DEFAULT 'pending', -- 'pending', 'confirmed', 'completed', 'cancelled'
    "paymentStatus" TEXT DEFAULT 'pending', -- 'pending', 'paid_to_client', 'paid_to_business'
    notes TEXT,
    "clientId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "staffId" TEXT,
    createdAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updatedAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY ("clientId") REFERENCES "User"(id) ON DELETE CASCADE,
    FOREIGN KEY ("serviceId") REFERENCES "Service"(id) ON DELETE CASCADE,
    FOREIGN KEY ("businessId") REFERENCES "Business"(id) ON DELETE CASCADE,
    FOREIGN KEY ("staffId") REFERENCES "Staff"(id) ON DELETE SET NULL
);

-- Verification Tokens table (for email verification and password reset)
CREATE TABLE "VerificationToken" (
    id TEXT PRIMARY KEY DEFAULT 'token_' || uuid_generate_v4(),
    "userId" TEXT NOT NULL,
    token TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL, -- 'email_verification' or 'password_reset'
    "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    used BOOLEAN DEFAULT false,
    createdAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY ("userId") REFERENCES "User"(id) ON DELETE CASCADE
);

-- Messages table
CREATE TABLE "Message" (
    id TEXT PRIMARY KEY DEFAULT 'message_' || uuid_generate_v4(),
    content TEXT NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "isRead" BOOLEAN DEFAULT false,
    "senderId" TEXT NOT NULL,
    "receiverId" TEXT NOT NULL,
    FOREIGN KEY ("senderId") REFERENCES "User"(id) ON DELETE CASCADE,
    FOREIGN KEY ("receiverId") REFERENCES "User"(id) ON DELETE CASCADE
);

-- Reviews table
CREATE TABLE "Review" (
    id TEXT PRIMARY KEY DEFAULT 'review_' || uuid_generate_v4(),
    rating INTEGER NOT NULL, -- 1-5
    comment TEXT,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "clientId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "serviceId" TEXT,
    FOREIGN KEY ("clientId") REFERENCES "User"(id) ON DELETE CASCADE,
    FOREIGN KEY ("businessId") REFERENCES "Business"(id) ON DELETE CASCADE,
    FOREIGN KEY ("serviceId") REFERENCES "Service"(id) ON DELETE SET NULL
);

-- OAuth Providers table (for Google and Apple authentication)
CREATE TABLE "OAuthProvider" (
    id TEXT PRIMARY KEY DEFAULT 'oauth_' || uuid_generate_v4(),
    "userId" TEXT NOT NULL,
    provider TEXT NOT NULL, -- 'google' or 'apple'
    "providerId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "expiresAt" TIMESTAMP WITH TIME ZONE,
    createdAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updatedAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY ("userId") REFERENCES "User"(id) ON DELETE CASCADE,
    UNIQUE("userId", provider)
);

-- Sessions table (for session management)
CREATE TABLE "Session" (
    id TEXT PRIMARY KEY DEFAULT 'session_' || uuid_generate_v4(),
    "userId" TEXT NOT NULL,
    token TEXT UNIQUE NOT NULL,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    createdAt TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY ("userId") REFERENCES "User"(id) ON DELETE CASCADE
);

-- Withdrawals table (for business withdrawal requests)
CREATE TABLE "Withdrawal" (
    id TEXT PRIMARY KEY DEFAULT 'withdrawal_' || uuid_generate_v4(),
    "businessId" TEXT NOT NULL,
    amount FLOAT NOT NULL,
    status TEXT DEFAULT 'pending', -- 'pending', 'approved', 'declined'
    "accountName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY ("businessId") REFERENCES "Business"(id) ON DELETE CASCADE
);

-- Indexes for better performance
CREATE INDEX idx_booking_client ON "Booking"("clientId");
CREATE INDEX idx_booking_service ON "Booking"("serviceId");
CREATE INDEX idx_booking_business ON "Booking"("businessId");
CREATE INDEX idx_booking_staff ON "Booking"("staffId");
CREATE INDEX idx_message_sender ON "Message"("senderId");
CREATE INDEX idx_message_receiver ON "Message"("receiverId");
CREATE INDEX idx_review_client ON "Review"("clientId");
CREATE INDEX idx_review_business ON "Review"("businessId");
CREATE INDEX idx_review_service ON "Review"("serviceId");
CREATE INDEX idx_verification_token ON "VerificationToken"(token);
CREATE INDEX idx_session_token ON "Session"(token);
CREATE INDEX idx_session_user ON "Session"("userId");
CREATE INDEX idx_oauth_provider ON "OAuthProvider"("providerId");
CREATE INDEX idx_oauth_user ON "OAuthProvider"("userId");

-- Indexes for Withdrawal table
CREATE INDEX idx_withdrawal_business ON "Withdrawal"("businessId");
CREATE INDEX idx_withdrawal_status ON "Withdrawal"(status);
CREATE INDEX idx_withdrawal_created_at ON "Withdrawal"("createdAt");

-- Function to update the updatedAt timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    -- Check if the NEW record has the updatedAt column
    IF TG_TABLE_NAME = 'User' THEN
        NEW."updatedAt" = NOW();
    ELSIF TG_TABLE_NAME = 'Business' THEN
        NEW."updatedAt" = NOW();
    ELSIF TG_TABLE_NAME = 'Staff' THEN
        NEW."updatedAt" = NOW();
    ELSIF TG_TABLE_NAME = 'Service' THEN
        NEW."updatedAt" = NOW();
    ELSIF TG_TABLE_NAME = 'Booking' THEN
        NEW."updatedAt" = NOW();
    ELSIF TG_TABLE_NAME = 'OAuthProvider' THEN
        NEW."updatedAt" = NOW();
    ELSIF TG_TABLE_NAME = 'Withdrawal' THEN
        NEW."updatedAt" = NOW();
    END IF;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers to automatically update the updatedAt timestamp
CREATE TRIGGER update_user_updated_at BEFORE UPDATE ON "User" FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_business_updated_at BEFORE UPDATE ON "Business" FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_staff_updated_at BEFORE UPDATE ON "Staff" FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_service_updated_at BEFORE UPDATE ON "Service" FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_booking_updated_at BEFORE UPDATE ON "Booking" FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_oauth_provider_updated_at BEFORE UPDATE ON "OAuthProvider" FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_withdrawal_updated_at BEFORE UPDATE ON "Withdrawal" FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
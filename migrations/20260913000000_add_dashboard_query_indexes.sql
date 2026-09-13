-- Add indexes for columns frequently queried by the admin dashboard analytics
-- These indexes speed up the 19 parallel queries in getDashboardStats()

-- Booking.date: used by monthlyBookings, dailyRevenue, weeklyBookings, trend calculations
CREATE INDEX IF NOT EXISTS "idx_booking_date" ON "Booking"("date");

-- Booking.status: used by dailyRevenue, completedBookings, revenueStats, bookingStatuses
CREATE INDEX IF NOT EXISTS "idx_booking_status" ON "Booking"("status");

-- Booking."clientId": used by cityStats join
CREATE INDEX IF NOT EXISTS "idx_booking_client_id" ON "Booking"("clientId");

-- Booking."businessId": used by cityStats business join
CREATE INDEX IF NOT EXISTS "idx_booking_business_id" ON "Booking"("businessId");

-- User."createdAt": used by userGrowth, newUsers, trend calculations
CREATE INDEX IF NOT EXISTS "idx_user_created_at" ON "User"("createdAt");

-- User."city": used by cityStats user aggregation
CREATE INDEX IF NOT EXISTS "idx_user_city" ON "User"("city");

-- Business."city": used by cityStats business aggregation
CREATE INDEX IF NOT EXISTS "idx_business_city" ON "Business"("city");

-- Report."createdAt": used by recentDisputes ordering
CREATE INDEX IF NOT EXISTS "idx_report_created_at" ON "Report"("createdAt");

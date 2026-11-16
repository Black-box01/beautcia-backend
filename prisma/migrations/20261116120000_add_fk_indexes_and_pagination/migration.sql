export async function up(pm: import('@prisma/client/runtime/helpers').PrismaPromise<any>): Promise<void> {
  // Composite indexes to support the cron queries and staff-service lookups
  await pm.$`CREATE INDEX IF NOT EXISTS "idx_service_businessId" ON "Service" USING btree ("businessId")`;
  await pm.$`CREATE INDEX IF NOT EXISTS "idx_staff_businessId" ON "Staff" USING btree ("businessId")`;
}

export async function down(pm: import('@prisma/client/runtime/helpers').PrismaPromise<any>): Promise<void> {
  await pm.$`DROP INDEX IF EXISTS "idx_service_businessId"`;
  await pm.$`DROP INDEX IF EXISTS "idx_staff_businessId"`;
}
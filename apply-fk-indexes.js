require('dotenv').config({path: 'C:/Users/Black-Box/Documents/builds/beautcia/beautcia-backend/.env'});
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

async function run() {
  try {
    // Create missing FK indexes
    await pool.query('CREATE INDEX IF NOT EXISTS "idx_service_businessId" ON "Service" USING btree ("businessId")');
    console.log('Created idx_service_businessId on Service');

    await pool.query('CREATE INDEX IF NOT EXISTS "idx_staff_businessId" ON "Staff" USING btree ("businessId")');
    console.log('Created idx_staff_businessId on Staff');

    // Verify
    const indexes = await pool.query(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename IN (SELECT unnest($1::text[]))`,
      [['Service', 'Staff']]
    );
    console.log('\nIndexes on Service/Staff:');
    for (const r of indexes.rows) console.log(`  ${r.indexname}: ${r.indexdef}`);

    await pool.end();
  } catch (e) {
    console.error('Error:', e.message);
    process.exit(1);
  }
}

run();
const { neon } = require('@neondatabase/serverless');
require('dotenv').config();

async function createSupportMessageTable() {
  const sql = neon(process.env.DATABASE_URL);
  
  try {
    console.log('Checking if SupportMessage table exists...');
    
    // Check if table exists
    const result = await sql(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_name = 'SupportMessage'
      );
    `);
    
    if (result[0].exists) {
      console.log('✓ SupportMessage table already exists');
      return;
    }
    
    console.log('SupportMessage table does not exist. Creating it...');
    
    // Create the SupportMessage table
    await sql(`
      CREATE TABLE "SupportMessage" (
        "id" TEXT NOT NULL DEFAULT ('support_' || gen_random_uuid()),
        "userId" TEXT NOT NULL,
        "message" TEXT NOT NULL,
        "timestamp" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
        "isRead" BOOLEAN DEFAULT false,
        "priority" TEXT DEFAULT 'normal',
        "createdAt" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
        
        CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
      );
    `);
    
    // Create indexes
    await sql(`CREATE INDEX "idx_support_user" ON "SupportMessage"("userId");`);
    await sql(`CREATE INDEX "idx_support_is_read" ON "SupportMessage"("isRead");`);
    await sql(`CREATE INDEX "idx_support_priority" ON "SupportMessage"("priority");`);
    await sql(`CREATE INDEX "idx_support_created_at" ON "SupportMessage"("createdAt");`);
    
    // Add foreign key constraint
    await sql(`
      ALTER TABLE "SupportMessage" 
      ADD CONSTRAINT "SupportMessage_userid_fkey" 
      FOREIGN KEY ("userId") 
      REFERENCES "User"("id") 
      ON DELETE CASCADE 
      ON UPDATE NO ACTION;
    `);
    
    console.log('✓ SupportMessage table created successfully');
    console.log('✓ Indexes and foreign key constraint added');
    
  } catch (error) {
    console.error('❌ Error creating SupportMessage table:', error.message);
    throw error;
  } finally {
    // Close the connection gracefully if possible
  }
}

// Run the function if this file is executed directly
if (require.main === module) {
  createSupportMessageTable()
    .then(() => {
      console.log('\n✅ SupportMessage table setup completed!');
    })
    .catch(err => {
      console.error('\n❌ Setup failed:', err);
      process.exit(1);
    });
}

module.exports = { createSupportMessageTable };
const { PrismaClient } = require('./generated/prisma');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');

async function testSupportMessages() {
  // Create a PostgreSQL connection pool
  const connectionString = process.env.DATABASE_URL;
  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  
  const prisma = new PrismaClient({ adapter });

  try {
    console.log('Testing Support Messages functionality...\n');

    // Get a sample user to test with
    const users = await prisma.user.findMany({
      take: 1,
      select: {
        id: true,
        name: true,
        email: true
      }
    });

    if (users.length === 0) {
      console.log('No users found. Please create a user first.');
      return;
    }

    const testUser = users[0];
    console.log(`Using user: ${testUser.name} (${testUser.email})\n`);

    // Test creating a support message
    console.log('1. Creating a support message...');
    const newMessage = await prisma.supportMessage.create({
      data: {
        userId: testUser.id,
        senderId: testUser.id,
        message: 'This is a test support message from the user.',
        priority: 'normal'
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    });
    console.log('✓ Support message created successfully:', newMessage.id);
    console.log('  Message:', newMessage.message);
    console.log('  Priority:', newMessage.priority);
    console.log('  From:', newMessage.user.name);

    // Test getting all support messages
    console.log('\n2. Fetching all support messages...');
    const allMessages = await prisma.supportMessage.findMany({
      include: {
        user: {
          select: {
            name: true,
            email: true
          }
        }
      },
      orderBy: {
        createdAt: 'desc'
      },
      take: 10
    });
    console.log(`✓ Found ${allMessages.length} support messages`);

    // Test getting user's support messages
    console.log('\n3. Fetching user\'s support messages...');
    const userMessages = await prisma.supportMessage.findMany({
      where: {
        userId: testUser.id
      },
      orderBy: {
        createdAt: 'desc'
      }
    });
    console.log(`✓ Found ${userMessages.length} messages from user ${testUser.name}`);

    // Test updating a support message (mark as read)
    console.log('\n4. Updating support message (mark as read)...');
    const updatedMessage = await prisma.supportMessage.update({
      where: {
        id: newMessage.id
      },
      data: {
        isRead: true
      },
      include: {
        user: {
          select: {
            name: true
          }
        }
      }
    });
    console.log(`✓ Message marked as read: ${updatedMessage.isRead}`);

    // Test getting unread count
    console.log('\n5. Getting unread support messages count...');
    const unreadCount = await prisma.supportMessage.count({
      where: {
        isRead: false
      }
    });
    console.log(`✓ Unread messages count: ${unreadCount}`);

    console.log('\n✓ All support message tests completed successfully!');
    
  } catch (error) {
    console.error('❌ Error during support message tests:', error.message);
  } finally {
    await prisma.$disconnect();
  }
}

// Run the test
if (require.main === module) {
  testSupportMessages().catch(console.error);
}

module.exports = { testSupportMessages };
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class MessagingService {
  constructor(private readonly databaseService: DatabaseService) {}

  async sendMessage(senderId: string, recipientId: string, content: string) {
    // Create message in database
    const newMessages = await this.databaseService.query(
      `INSERT INTO "Message" (id, content, "senderId", "receiverId", "timestamp", "isRead") 
       VALUES ($1, $2, $3, $4, NOW(), $5) 
       RETURNING *`,
      [(await import('uuid')).v4(), content, senderId, recipientId, false],
    );

    const message = newMessages[0];

    // Get sender and receiver details
    const senders = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [message.senderId],
    );

    const receivers = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [message.receiverId],
    );

    return {
      ...message,
      sender: senders.length > 0 ? senders[0] : null,
      receiver: receivers.length > 0 ? receivers[0] : null,
    };
  }

  async getConversation(userId1: string, userId2: string, limit: number = 50) {
    // Get messages between two users
    const messages = await this.databaseService.query(
      `SELECT m.*, 
              s.email as "senderEmail", s.name as "senderName",
              r.email as "receiverEmail", r.name as "receiverName"
       FROM "Message" m
       JOIN "User" s ON m."senderId" = s.id
       JOIN "User" r ON m."receiverId" = r.id
       WHERE (m."senderId" = $1 AND m."receiverId" = $2) 
          OR (m."senderId" = $2 AND m."receiverId" = $1)
       ORDER BY m.timestamp ASC
       LIMIT $3`,
      [userId1, userId2, limit],
    );

    // Add sender and receiver details
    const messagesWithDetails = messages.map((message) => ({
      ...message,
      sender: {
        id: message.senderId,
        email: message.senderEmail,
        name: message.senderName,
      },
      receiver: {
        id: message.receiverId,
        email: message.receiverEmail,
        name: message.receiverName,
      },
    }));

    return messagesWithDetails;
  }

  async getUserMessages(userId: string, limit: number = 50) {
    // Get all messages for a user (sent and received)
    const messages = await this.databaseService.query(
      `SELECT m.*, 
              s.email as "senderEmail", s.name as "senderName",
              r.email as "receiverEmail", r.name as "receiverName"
       FROM "Message" m
       JOIN "User" s ON m."senderId" = s.id
       JOIN "User" r ON m."receiverId" = r.id
       WHERE m."senderId" = $1 OR m."receiverId" = $1
       ORDER BY m.timestamp DESC
       LIMIT $2`,
      [userId, limit],
    );

    // Add sender and receiver details
    const messagesWithDetails = messages.map((message) => ({
      ...message,
      sender: {
        id: message.senderId,
        email: message.senderEmail,
        name: message.senderName,
      },
      receiver: {
        id: message.receiverId,
        email: message.receiverEmail,
        name: message.receiverName,
      },
    }));

    return messagesWithDetails;
  }

  async markAsRead(messageId: string, userId: string) {
    // Only receiver can mark message as read
    const messages = await this.databaseService.query(
      'SELECT * FROM "Message" WHERE id = $1',
      [messageId],
    );

    if (messages.length === 0 || messages[0].receiverId !== userId) {
      throw new Error('Unauthorized to mark this message as read');
    }

    const updatedMessages = await this.databaseService.query(
      'UPDATE "Message" SET "isRead" = $1, "timestamp" = "timestamp" WHERE id = $2 RETURNING *',
      [true, messageId],
    );

    return updatedMessages[0];
  }

  async getUnreadCount(userId: string) {
    const result = await this.databaseService.query(
      'SELECT COUNT(*) as count FROM "Message" WHERE "receiverId" = $1 AND "isRead" = $2',
      [userId, false],
    );

    return parseInt(result[0].count, 10);
  }

  // Support Chat Methods

  async sendSupportMessage(
    userId: string,
    senderId: string,
    content: string,
    replyToId?: string,
  ) {
    const id = (await import('uuid')).v4();
    const query = `
      INSERT INTO "SupportMessage" (
        id, "userId", "senderId", message, "replyToId", "timestamp", "createdAt", "updatedAt", "isRead", "isDeleted"
      ) VALUES ($1, $2, $3, $4, $5, NOW(), NOW(), NOW(), $6, $7)
      RETURNING *
    `;

    // If sender is the user, it is unread for admin. If sender is admin (senderId != userId), it is unread for user?
    // Actually, "isRead" usually means "Has the recipient read it?".
    // If user sends, recipient is Admin.
    // If admin sends, recipient is User.
    const isRead = false;

    const result = await this.databaseService.query(query, [
      id,
      userId,
      senderId,
      content,
      replyToId || null,
      isRead,
      false,
    ]);

    const message = result[0];

    // Fetch sender details
    const senders = await this.databaseService.query(
      'SELECT id, name, email, role FROM "User" WHERE id = $1',
      [senderId],
    );

    return {
      ...message,
      sender: senders[0] || null,
    };
  }

  async getSupportMessages(userId: string, limit: number = 50) {
    const query = `
      SELECT sm.*, 
             u.name as "senderName", u.email as "senderEmail", u.role as "senderRole"
      FROM "SupportMessage" sm
      LEFT JOIN "User" u ON sm."senderId" = u.id
      WHERE sm."userId" = $1
      ORDER BY sm.timestamp ASC
      LIMIT $2
    `;

    const messages = await this.databaseService.query(query, [userId, limit]);

    return messages.map((msg) => ({
      ...msg,
      message: msg.isDeleted ? 'Message deleted' : msg.message,
      sender: {
        id: msg.senderId,
        name: msg.senderName,
        email: msg.senderEmail,
        role: msg.senderRole,
      },
    }));
  }

  async editSupportMessage(
    messageId: string,
    userId: string,
    newContent: string,
  ) {
    // Check ownership
    const existing = await this.databaseService.query(
      'SELECT * FROM "SupportMessage" WHERE id = $1',
      [messageId],
    );

    if (existing.length === 0) throw new Error('Message not found');
    if (existing[0].senderId !== userId) throw new Error('Unauthorized');

    // Add to history
    const oldHistory = existing[0].editHistory
      ? JSON.parse(existing[0].editHistory)
      : [];
    oldHistory.push({
      content: existing[0].message,
      timestamp: new Date().toISOString(),
    });

    const query = `
      UPDATE "SupportMessage" 
      SET message = $1, "editHistory" = $2, "editedAt" = NOW()
      WHERE id = $3
      RETURNING *
    `;

    const result = await this.databaseService.query(query, [
      newContent,
      JSON.stringify(oldHistory),
      messageId,
    ]);

    return result[0];
  }

  async softDeleteSupportMessage(messageId: string, userId: string) {
    const existing = await this.databaseService.query(
      'SELECT * FROM "SupportMessage" WHERE id = $1',
      [messageId],
    );

    if (existing.length === 0) throw new Error('Message not found');
    if (existing[0].senderId !== userId) throw new Error('Unauthorized');

    const query = `
      UPDATE "SupportMessage" 
      SET "isDeleted" = true
      WHERE id = $1
      RETURNING *
    `;

    const result = await this.databaseService.query(query, [messageId]);
    return result[0];
  }

  async reactToSupportMessage(
    messageId: string,
    userId: string,
    reaction: string,
  ) {
    const existing = await this.databaseService.query(
      'SELECT * FROM "SupportMessage" WHERE id = $1',
      [messageId],
    );

    if (existing.length === 0) throw new Error('Message not found');

    const reactions = existing[0].reactions
      ? JSON.parse(existing[0].reactions)
      : {};

    // Toggle reaction
    if (!reactions[reaction]) reactions[reaction] = [];

    if (reactions[reaction].includes(userId)) {
      reactions[reaction] = reactions[reaction].filter(
        (id: string) => id !== userId,
      );
      if (reactions[reaction].length === 0) delete reactions[reaction];
    } else {
      reactions[reaction].push(userId);
    }

    const query = `
      UPDATE "SupportMessage" 
      SET reactions = $1
      WHERE id = $2
      RETURNING *
    `;

    const result = await this.databaseService.query(query, [
      JSON.stringify(reactions),
      messageId,
    ]);
    return result[0];
  }

  async markSupportMessagesAsRead(userId: string) {
    // Mark all messages in the user's thread (userId matches)
    // where sender is NOT the user (so it's from admin) as read.
    const query = `
      UPDATE "SupportMessage"
      SET "isRead" = true
      WHERE "userId" = $1 AND "senderId" != $1 AND "isRead" = false
    `;

    await this.databaseService.query(query, [userId]);
  }
}

import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class MessagingService {
  constructor(private readonly databaseService: DatabaseService) {}

  async sendMessage(senderId: string, recipientId: string, content: string) {
    // Create message in database
    const newMessages = await this.databaseService.query(
      `INSERT INTO "Message" (id, content, "senderId", "receiverId", "timestamp", "isRead") 
       VALUES ($1, $2, $3, $4, NOW(), $5) 
       RETURNING *`,
      [uuidv4(), content, senderId, recipientId, false]
    );

    const message = newMessages[0];
    
    // Get sender and receiver details
    const senders = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [message.senderId]
    );
    
    const receivers = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [message.receiverId]
    );

    return {
      ...message,
      sender: senders.length > 0 ? senders[0] : null,
      receiver: receivers.length > 0 ? receivers[0] : null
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
      [userId1, userId2, limit]
    );

    // Add sender and receiver details
    const messagesWithDetails = messages.map((message) => ({
      ...message,
      sender: {
        id: message.senderId,
        email: message.senderEmail,
        name: message.senderName
      },
      receiver: {
        id: message.receiverId,
        email: message.receiverEmail,
        name: message.receiverName
      }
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
      [userId, limit]
    );

    // Add sender and receiver details
    const messagesWithDetails = messages.map((message) => ({
      ...message,
      sender: {
        id: message.senderId,
        email: message.senderEmail,
        name: message.senderName
      },
      receiver: {
        id: message.receiverId,
        email: message.receiverEmail,
        name: message.receiverName
      }
    }));

    return messagesWithDetails;
  }

  async markAsRead(messageId: string, userId: string) {
    // Only receiver can mark message as read
    const messages = await this.databaseService.query(
      'SELECT * FROM "Message" WHERE id = $1',
      [messageId]
    );

    if (messages.length === 0 || messages[0].receiverId !== userId) {
      throw new Error('Unauthorized to mark this message as read');
    }

    const updatedMessages = await this.databaseService.query(
      'UPDATE "Message" SET "isRead" = $1, "timestamp" = "timestamp" WHERE id = $2 RETURNING *',
      [true, messageId]
    );

    return updatedMessages[0];
  }

  async getUnreadCount(userId: string) {
    const result = await this.databaseService.query(
      'SELECT COUNT(*) as count FROM "Message" WHERE "receiverId" = $1 AND "isRead" = $2',
      [userId, false]
    );
    
    return parseInt(result[0].count, 10);
  }
}
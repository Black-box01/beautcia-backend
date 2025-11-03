import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MessagingService {
  constructor(private readonly prisma: PrismaService) {}

  async sendMessage(senderId: string, recipientId: string, content: string) {
    // Create message in database
    const message = await this.prisma.message.create({
      data: {
        content,
        sender: {
          connect: { id: senderId },
        },
        receiver: {
          connect: { id: recipientId },
        },
      },
      include: {
        sender: true,
        receiver: true,
      },
    });

    return message;
  }

  async getConversation(userId1: string, userId2: string, limit: number = 50) {
    // Get messages between two users
    const messages = await this.prisma.message.findMany({
      where: {
        OR: [
          {
            AND: [
              { senderId: userId1 },
              { receiverId: userId2 },
            ],
          },
          {
            AND: [
              { senderId: userId2 },
              { receiverId: userId1 },
            ],
          },
        ],
      },
      include: {
        sender: true,
        receiver: true,
      },
      orderBy: {
        timestamp: 'asc',
      },
      take: limit,
    });

    return messages;
  }

  async getUserMessages(userId: string, limit: number = 50) {
    // Get all messages for a user (sent and received)
    const messages = await this.prisma.message.findMany({
      where: {
        OR: [
          { senderId: userId },
          { receiverId: userId },
        ],
      },
      include: {
        sender: true,
        receiver: true,
      },
      orderBy: {
        timestamp: 'desc',
      },
      take: limit,
    });

    return messages;
  }

  async markAsRead(messageId: string, userId: string) {
    // Only receiver can mark message as read
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
    });

    if (!message || message.receiverId !== userId) {
      throw new Error('Unauthorized to mark this message as read');
    }

    return this.prisma.message.update({
      where: { id: messageId },
      data: { isRead: true },
    });
  }

  async getUnreadCount(userId: string) {
    return this.prisma.message.count({
      where: {
        receiverId: userId,
        isRead: false,
      },
    });
  }
}
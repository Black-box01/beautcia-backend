import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  async createSupportMessage(
    userId: string,
    message: string,
    priority: string = 'normal',
  ) {
    return await this.prisma.supportMessage.create({
      data: {
        userId,
        senderId: userId,
        message,
        priority,
      } as any,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  }

  async createAdminSupportMessage(
    userId: string,
    adminId: string,
    message: string,
    priority: string = 'normal',
  ) {
    return await this.prisma.supportMessage.create({
      data: {
        userId,
        senderId: adminId,
        message,
        priority,
      } as any,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  }

  async getAllSupportMessages(
    page: number = 1,
    limit: number = 10,
    isRead?: boolean,
    priority?: string,
  ) {
    const skip = (page - 1) * limit;

    const whereClause: any = {};
    if (isRead !== undefined) {
      whereClause.isRead = isRead;
    }
    if (priority) {
      whereClause.priority = priority;
    }

    const [messages, totalCount] = await Promise.all([
      this.prisma.supportMessage.findMany({
        where: whereClause,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip,
        take: limit,
      }),
      this.prisma.supportMessage.count({ where: whereClause }),
    ]);

    return {
      messages,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
      currentPage: page,
    };
  }

  async getUserSupportMessages(
    userId: string,
    page: number = 1,
    limit: number = 10,
  ) {
    const skip = (page - 1) * limit;

    const [messages, totalCount] = await Promise.all([
      this.prisma.supportMessage.findMany({
        where: {
          userId,
        },
        orderBy: {
          createdAt: 'asc',
        },
        skip,
        take: limit,
      }),
      this.prisma.supportMessage.count({
        where: {
          userId,
        },
      }),
    ]);

    return {
      messages,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
      currentPage: page,
    };
  }

  async getSupportMessageById(id: string) {
    return await this.prisma.supportMessage.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  }

  async updateSupportMessage(
    id: string,
    data: { isRead?: boolean; priority?: string },
  ) {
    return await this.prisma.supportMessage.update({
      where: { id },
      data,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  }

  async deleteSupportMessage(id: string) {
    return await this.prisma.supportMessage.delete({
      where: { id },
    });
  }

  async getUnreadCount() {
    return await this.prisma.supportMessage.count({
      where: {
        isRead: false,
      },
    });
  }

  async getUserUnreadCount(userId: string) {
    return await this.prisma.supportMessage.count({
      where: {
        userId,
        senderId: { not: userId },
        isRead: false,
      } as any,
    });
  }

  async markMessagesAsRead(userId: string) {
    return await this.prisma.supportMessage.updateMany({
      where: {
        userId,
        senderId: { not: userId },
        isRead: false,
      } as any,
      data: {
        isRead: true,
      },
    });
  }
}

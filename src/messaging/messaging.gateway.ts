import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MessagingService } from './messaging.service';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
@UseGuards(JwtAuthGuard)
export class MessagingGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  constructor(private readonly messagingService: MessagingService) {}

  @WebSocketServer()
  server: Server;

  private connectedUsers = new Map<string, string>(); // userId -> socketId

  handleConnection(client: Socket) {
    // Extract userId from the authenticated user
    const userId = (client as any).user?.userId;
    if (userId) {
      this.connectedUsers.set(userId, client.id);
      console.log(`User ${userId} connected with socket ${client.id}`);

      // Notify others that user is online
      client.broadcast.emit('userOnline', { userId });
    }
  }

  handleDisconnect(client: Socket) {
    // Remove user from connected users
    const userId = (client as any).user?.userId;
    if (userId) {
      this.connectedUsers.delete(userId);
      console.log(`User ${userId} disconnected`);

      // Notify others that user is offline
      client.broadcast.emit('userOffline', { userId });
    }
  }

  @SubscribeMessage('sendMessage')
  async handleMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { recipientId: string; content: string },
  ) {
    const senderId = (client as any).user?.userId;

    if (!senderId) {
      client.emit('error', { message: 'Unauthorized' });
      return;
    }

    // Save message to database
    try {
      const message = await this.messagingService.sendMessage(
        senderId,
        data.recipientId,
        data.content,
      );

      // Check if recipient is online
      const recipientSocketId = this.connectedUsers.get(data.recipientId);

      if (recipientSocketId) {
        // Send message to recipient
        this.server.to(recipientSocketId).emit('receiveMessage', message);
      }

      // Send confirmation to sender
      client.emit('messageSent', message);
    } catch (error) {
      client.emit('error', { message: 'Failed to send message' });
    }
  }

  @SubscribeMessage('joinRoom')
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    client.join(data.roomId);
    client.emit('joinedRoom', { roomId: data.roomId });
  }

  @SubscribeMessage('leaveRoom')
  async handleLeaveRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    client.leave(data.roomId);
    client.emit('leftRoom', { roomId: data.roomId });
  }

  @SubscribeMessage('sendRoomMessage')
  async handleRoomMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string; content: string },
  ) {
    const senderId = (client as any).user?.userId;

    if (!senderId) {
      client.emit('error', { message: 'Unauthorized' });
      return;
    }

    // Broadcast to room
    client.to(data.roomId).emit('receiveRoomMessage', {
      roomId: data.roomId,
      senderId,
      content: data.content,
      timestamp: new Date(),
    });

    // Send confirmation to sender
    client.emit('roomMessageSent', {
      roomId: data.roomId,
      content: data.content,
      timestamp: new Date(),
    });
  }

  // Support Chat Events

  @SubscribeMessage('joinSupport')
  async handleJoinSupport(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { targetUserId: string },
  ) {
    const userId = (client as any).user?.userId;
    // TODO: Verify if user is admin or the target user
    // For now, assume if targetUserId != userId, they must be admin (handled by guard usually)

    const roomId = `support_${data.targetUserId}`;
    client.join(roomId);
    client.emit('joinedSupport', { roomId });
  }

  @SubscribeMessage('sendSupportMessage')
  async handleSupportMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: {
      targetUserId: string;
      content: string;
      replyToId?: string;
      clientMessageId?: string;
    },
  ) {
    const senderId = (client as any).user?.userId;
    if (!senderId) return;

    try {
      const message = await this.messagingService.sendSupportMessage(
        data.targetUserId, // The "owner" of the support thread
        senderId, // Who is writing
        data.content,
        data.replyToId,
      );

      const messageWithClientId = {
        ...message,
        clientMessageId: data.clientMessageId,
      };

      const roomId = `support_${data.targetUserId}`;
      this.server.to(roomId).emit('receiveSupportMessage', messageWithClientId);

      // If sender is not in the room (e.g. just connected), send back confirmation
      client.emit('supportMessageSent', messageWithClientId);

      // Notify admins if it's a new message from user?
      // Maybe broadcast to a global "support_admins" room for notifications
      if (senderId === data.targetUserId) {
        this.server
          .to('support_admins')
          .emit('newSupportTicket', messageWithClientId);
      }
    } catch (error) {
      console.error(error);
      client.emit('error', {
        message: 'Failed to send support message',
        clientMessageId: data.clientMessageId,
      });
    }
  }

  @SubscribeMessage('editSupportMessage')
  async handleEditSupportMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { messageId: string; content: string },
  ) {
    const userId = (client as any).user?.userId;
    try {
      const updated = await this.messagingService.editSupportMessage(
        data.messageId,
        userId,
        data.content,
      );
      // We need to know which room to emit to. The message has userId.
      // But we don't have it here easily without fetching.
      // Ideally client sends the context or we fetch it.
      // Let's rely on client sending the thread owner ID or fetch it.
      // For simplicity, let's fetch in service or return it.

      // We need to find the room. The room is `support_${updated.userId}`.
      const roomId = `support_${updated.userId}`;
      this.server.to(roomId).emit('supportMessageUpdated', updated);
    } catch (error) {
      client.emit('error', { message: 'Failed to edit message' });
    }
  }

  @SubscribeMessage('deleteSupportMessage')
  async handleDeleteSupportMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { messageId: string },
  ) {
    const userId = (client as any).user?.userId;
    try {
      const deleted = await this.messagingService.softDeleteSupportMessage(
        data.messageId,
        userId,
      );
      const roomId = `support_${deleted.userId}`;
      this.server
        .to(roomId)
        .emit('supportMessageDeleted', { messageId: data.messageId });
    } catch (error) {
      client.emit('error', { message: 'Failed to delete message' });
    }
  }

  @SubscribeMessage('reactSupportMessage')
  async handleReactSupportMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { messageId: string; reaction: string },
  ) {
    const userId = (client as any).user?.userId;
    try {
      const updated = await this.messagingService.reactToSupportMessage(
        data.messageId,
        userId,
        data.reaction,
      );
      const roomId = `support_${updated.userId}`;
      this.server.to(roomId).emit('supportMessageReaction', updated);
    } catch (error) {
      client.emit('error', { message: 'Failed to react' });
    }
  }

  @SubscribeMessage('typingSupport')
  async handleTypingSupport(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { targetUserId: string; isTyping: boolean },
  ) {
    const senderId = (client as any).user?.userId;
    if (!senderId) return;

    const roomId = `support_${data.targetUserId}`;
    // Broadcast to others in the room (excluding sender)
    client.to(roomId).emit('supportTyping', {
      userId: senderId,
      isTyping: data.isTyping,
      targetUserId: data.targetUserId,
    });
  }

  @SubscribeMessage('joinAdminSupport')
  async handleJoinAdminSupport(@ConnectedSocket() client: Socket) {
    // Check if admin
    // const user = await this.userService.findById((client as any).user.userId);
    // if (user.role === 'admin') ...
    client.join('support_admins');
  }
}

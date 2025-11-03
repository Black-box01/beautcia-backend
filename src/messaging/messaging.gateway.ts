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
export class MessagingGateway implements OnGatewayConnection, OnGatewayDisconnect {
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
    @MessageBody() data: { recipientId: string; content: string }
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
    @MessageBody() data: { roomId: string }
  ) {
    client.join(data.roomId);
    client.emit('joinedRoom', { roomId: data.roomId });
  }

  @SubscribeMessage('leaveRoom')
  async handleLeaveRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string }
  ) {
    client.leave(data.roomId);
    client.emit('leftRoom', { roomId: data.roomId });
  }

  @SubscribeMessage('sendRoomMessage')
  async handleRoomMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string; content: string }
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
}
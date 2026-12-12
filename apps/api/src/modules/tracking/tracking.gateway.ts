import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/ws',
})
export class TrackingGateway {
  @WebSocketServer()
  server: Server;

  @SubscribeMessage('join:booking')
  handleJoinBooking(@ConnectedSocket() client: Socket, @MessageBody() data: { bookingId: string }) {
    if (data?.bookingId) {
      client.join(`booking:${data.bookingId}`);
      return { joined: `booking:${data.bookingId}` };
    }
    return { joined: null };
  }

  broadcastBookingUpdate(bookingId: string, payload: Record<string, unknown>) {
    this.server?.to(`booking:${bookingId}`).emit('booking:status_changed', payload);
  }

  broadcastLocationUpdate(bookingId: string, coords: { lat: number; lng: number; recordedAt: string }) {
    this.server?.to(`booking:${bookingId}`).emit('tracking:location_updated', coords);
  }
}

import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { AuthUser, WidgetSessionClaims } from '../auth/auth.types';

@WebSocketGateway({
  cors: { origin: '*', credentials: true },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket) {
    const auth = client.handshake.auth || {};
    const secret = process.env.JWT_SECRET || 'resolveflow-dev-access-secret-32chars-min';

    if (auth.token) {
      try {
        const user = this.jwt.verify<AuthUser>(auth.token, { secret });
        client.data.kind = 'staff';
        client.data.user = user;
        await client.join(`org:${user.organizationId}:agents`);
        await client.join(`user:${user.sub}`);
        return;
      } catch {
        client.disconnect(true);
        return;
      }
    }

    if (auth.widgetSessionToken) {
      try {
        const claims = this.jwt.verify<WidgetSessionClaims>(auth.widgetSessionToken, { secret });
        if (claims.type !== 'widget') throw new Error('Invalid token type');
        client.data.kind = 'widget';
        client.data.widget = claims;
        await client.join(`customer:${claims.customerId}`);
        return;
      } catch {
        client.disconnect(true);
        return;
      }
    }

    client.disconnect(true);
  }

  handleDisconnect(_client: Socket) {
    // Presence cleanup is non-blocking
  }

  @SubscribeMessage('ticket:join')
  async onJoinTicket(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { ticketId: string },
  ) {
    if (!payload?.ticketId) return { ok: false };
    if (client.data.kind === 'widget') {
      const owns = await this.prisma.ticket.findFirst({
        where: {
          id: payload.ticketId,
          customerId: client.data.widget.customerId,
          organizationId: client.data.widget.organizationId,
        },
        select: { id: true },
      });
      if (!owns) return { ok: false, error: 'FORBIDDEN' };
    }
    await client.join(`ticket:${payload.ticketId}`);
    return { ok: true, room: `ticket:${payload.ticketId}` };
  }

  @SubscribeMessage('ticket:leave')
  async onLeaveTicket(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { ticketId: string },
  ) {
    if (payload?.ticketId) {
      await client.leave(`ticket:${payload.ticketId}`);
    }
    return { ok: true };
  }

  @SubscribeMessage('typing:start')
  onTypingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { ticketId: string },
  ) {
    if (!payload?.ticketId) return;
    client.to(`ticket:${payload.ticketId}`).emit('typing:start', {
      ticketId: payload.ticketId,
      senderKind: client.data.kind,
    });
  }

  @SubscribeMessage('typing:stop')
  onTypingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { ticketId: string },
  ) {
    if (!payload?.ticketId) return;
    client.to(`ticket:${payload.ticketId}`).emit('typing:stop', {
      ticketId: payload.ticketId,
    });
  }

  @SubscribeMessage('agent:presence')
  async onAgentPresence(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { isOnline: boolean },
  ) {
    if (client.data.kind !== 'staff') return { ok: false };
    const user = client.data.user as AuthUser;
    await this.prisma.user.update({
      where: { id: user.sub },
      data: { isOnline: Boolean(payload.isOnline), lastSeenAt: new Date() },
    });
    this.server.to(`org:${user.organizationId}:agents`).emit('agent:presence', {
      userId: user.sub,
      isOnline: Boolean(payload.isOnline),
    });
    return { ok: true };
  }

  emitTicketCreated(organizationId: string, ticket: unknown) {
    this.server?.to(`org:${organizationId}:agents`).emit('ticket:created', { ticket });
  }

  emitTriageCompleted(organizationId: string, ticketId: string, payload: Record<string, unknown>) {
    this.server?.to(`org:${organizationId}:agents`).emit('ticket:triage_completed', {
      ticketId,
      ...payload,
    });
    this.server?.to(`ticket:${ticketId}`).emit('ticket:triage_completed', {
      ticketId,
      ...payload,
    });
  }

  emitAiDraftReady(organizationId: string, ticketId: string, draft: Record<string, unknown>) {
    this.server?.to(`org:${organizationId}:agents`).emit('ai:draft_ready', {
      ticketId,
      ...draft,
    });
    this.server?.to(`ticket:${ticketId}`).emit('ai:draft_ready', {
      ticketId,
      ...draft,
    });
  }

  emitNewMessage(
    organizationId: string,
    ticketId: string,
    message: Record<string, unknown>,
    isInternalNote: boolean,
  ) {
    if (isInternalNote) {
      this.server?.to(`org:${organizationId}:agents`).emit('message:new', { ticketId, message });
      return;
    }
    this.server?.to(`ticket:${ticketId}`).emit('message:new', { ticketId, message });
    this.server?.to(`org:${organizationId}:agents`).emit('message:new', { ticketId, message });
  }

  emitSlaBreached(organizationId: string, payload: Record<string, unknown>) {
    this.server?.to(`org:${organizationId}:agents`).emit('sla:breached', payload);
  }
}

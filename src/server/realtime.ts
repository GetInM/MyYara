import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import type { PublicUser } from '../lib/auth';
import {
  SlidingWindowRateLimiter,
  type ConversationRecord,
  type MessageRecord,
  type NotificationRecord,
} from '../lib/messaging';
import { authStore } from './auth';
import { emailService } from './email';
import { messagingStore } from './messaging';

interface AuthenticatedSocket extends Socket {
  data: {
    user?: PublicUser;
  };
}

class RealtimeHub {
  private io: SocketIOServer | null = null;
  private adminSocketIds = new Set<string>();
  private customerSocketIds = new Map<string, Set<string>>();
  private socketMessageLimiter = new SlidingWindowRateLimiter(25, 60_000);

  public attach(httpServer: HttpServer): void {
    if (this.io) return;

    this.io = new SocketIOServer(httpServer, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      serveClient: false,
    });

    this.io.use((socket: AuthenticatedSocket, next) => {
      const authToken =
        typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token
          : undefined;
      const headerAuth =
        typeof socket.handshake.headers.authorization === 'string'
          ? socket.handshake.headers.authorization
          : undefined;
      const bearer = authToken ? `Bearer ${authToken}` : headerAuth;
      const user = authStore.verifyBearerToken(bearer);
      if (!user) {
        next(new Error('UNAUTHORIZED'));
        return;
      }
      if (user.role === 'customer' && !user.isGuest && !user.emailVerified) {
        next(new Error('EMAIL_NOT_VERIFIED'));
        return;
      }
      socket.data.user = user;
      next();
    });

    this.io.on('connection', (socket: AuthenticatedSocket) => {
      const user = socket.data.user!;

      if (user.role === 'admin') {
        const wasOffline = this.adminSocketIds.size === 0;
        this.adminSocketIds.add(socket.id);
        socket.join('admin');
        if (wasOffline) {
          this.io?.emit('presence:admin', { online: true });
        }
        socket.emit('presence:snapshot', {
          adminOnline: true,
          onlineCustomerIds: Array.from(this.customerSocketIds.keys()),
        });
      } else {
        let set = this.customerSocketIds.get(user.id);
        const wasOffline = !set || set.size === 0;
        if (!set) {
          set = new Set<string>();
          this.customerSocketIds.set(user.id, set);
        }
        set.add(socket.id);
        socket.join(`customer:${user.id}`);
        if (wasOffline) {
          this.io?.to('admin').emit('presence:customer', {
            customerId: user.id,
            online: true,
          });
        }
        socket.emit('presence:admin', { online: this.isAdminOnline() });
      }

      socket.on('conversation:join', (conversationId: string, ack?: (res: unknown) => void) => {
        if (typeof conversationId !== 'string') return;
        const conv = messagingStore.getConversationById(conversationId);
        if (!conv) {
          ack?.({ ok: false, error: 'NOT_FOUND' });
          return;
        }
        if (user.role !== 'admin' && conv.customerId !== user.id) {
          ack?.({ ok: false, error: 'FORBIDDEN' });
          return;
        }
        socket.join(`conv:${conversationId}`);
        ack?.({ ok: true });
      });

      socket.on('conversation:leave', (conversationId: string) => {
        if (typeof conversationId === 'string') {
          socket.leave(`conv:${conversationId}`);
        }
      });

      socket.on(
        'typing:start',
        (payload: { conversationId?: string }) => {
          const conversationId = payload?.conversationId;
          if (!conversationId) return;
          const conv = messagingStore.getConversationById(conversationId);
          if (!conv) return;
          if (user.role !== 'admin' && conv.customerId !== user.id) return;
          socket.to(`conv:${conversationId}`).emit('typing:update', {
            conversationId,
            senderRole: user.role,
            senderName: user.fullName,
            isTyping: true,
          });
        }
      );

      socket.on(
        'typing:stop',
        (payload: { conversationId?: string }) => {
          const conversationId = payload?.conversationId;
          if (!conversationId) return;
          const conv = messagingStore.getConversationById(conversationId);
          if (!conv) return;
          if (user.role !== 'admin' && conv.customerId !== user.id) return;
          socket.to(`conv:${conversationId}`).emit('typing:update', {
            conversationId,
            senderRole: user.role,
            senderName: user.fullName,
            isTyping: false,
          });
        }
      );

      socket.on(
        'conversation:read',
        (payload: { conversationId?: string }, ack?: (res: unknown) => void) => {
          const conversationId = payload?.conversationId;
          if (!conversationId) return;
          const result = messagingStore.markConversationRead({
            conversationId,
            readerRole: user.role,
            customerId: user.id,
          });
          if (!result.ok) {
            ack?.({ ok: false });
            return;
          }
          this.broadcastReadReceipt(conversationId, user.role, result.readAt, result.conversation);
          ack?.({ ok: true, readAt: result.readAt });
        }
      );

      socket.on(
        'message:send',
        async (
          payload: {
            conversationId?: string;
            text?: string;
            attachmentIds?: string[];
          },
          ack?: (res: unknown) => void
        ) => {
          const conversationId = payload?.conversationId;
          if (!conversationId) {
            ack?.({ ok: false, message: 'Conversation ID required.' });
            return;
          }
          const rate = this.socketMessageLimiter.check(`sock:${user.id}`);
          if (!rate.allowed) {
            ack?.({
              ok: false,
              message: 'Sending too fast. Please wait a few seconds before sending again.',
            });
            return;
          }

          const res = messagingStore.addMessage({
            conversationId,
            senderRole: user.role,
            senderName: user.fullName,
            senderCustomerId: user.role === 'customer' ? user.id : undefined,
            text: payload.text,
            attachmentIds: Array.isArray(payload.attachmentIds) ? payload.attachmentIds : undefined,
          });

          if (!res.ok) {
            ack?.({ ok: false, message: res.message });
            return;
          }

          await this.handlePostMessageDispatch({
            conversation: res.conversation,
            message: res.message,
            isNewConversation: false,
            baseUrl: process.env.APP_URL?.trim() || 'http://localhost:3000',
          });

          ack?.({ ok: true, message: res.message, conversation: res.conversation });
        }
      );

      socket.on('disconnect', () => {
        if (user.role === 'admin') {
          this.adminSocketIds.delete(socket.id);
          if (this.adminSocketIds.size === 0) {
            this.io?.emit('presence:admin', { online: false });
          }
        } else {
          const set = this.customerSocketIds.get(user.id);
          if (set) {
            set.delete(socket.id);
            if (set.size === 0) {
              this.customerSocketIds.delete(user.id);
              this.io?.to('admin').emit('presence:customer', {
                customerId: user.id,
                online: false,
              });
            }
          }
        }
      });
    });
  }

  public isAdminOnline(): boolean {
    return this.adminSocketIds.size > 0;
  }

  public isCustomerOnline(customerId: string): boolean {
    const set = this.customerSocketIds.get(customerId);
    return Boolean(set && set.size > 0);
  }

  public getOnlineCustomerIds(): string[] {
    return Array.from(this.customerSocketIds.keys());
  }

  public broadcastConversationUpdate(conversation: ConversationRecord): void {
    if (!this.io) return;
    this.io.to('admin').emit('conversation:updated', { conversation });
    this.io.to(`customer:${conversation.customerId}`).emit('conversation:updated', { conversation });
    this.io.to(`conv:${conversation.id}`).emit('conversation:updated', { conversation });
  }

  public broadcastReadReceipt(
    conversationId: string,
    readerRole: 'customer' | 'admin',
    readAt: number,
    conversation: ConversationRecord
  ): void {
    if (!this.io) return;
    const payload = { conversationId, readerRole, readAt, conversation };
    this.io.to(`conv:${conversationId}`).emit('message:read', payload);
    this.io.to('admin').emit('conversation:updated', { conversation });
    this.io.to(`customer:${conversation.customerId}`).emit('conversation:updated', { conversation });
  }

  public emitNotification(notification: NotificationRecord): void {
    if (!this.io) return;
    if (notification.recipientRole === 'admin') {
      this.io.to('admin').emit('notification:new', { notification });
    } else {
      this.io.to(`customer:${notification.recipientId}`).emit('notification:new', { notification });
    }
  }

  public async handlePostMessageDispatch(params: {
    conversation: ConversationRecord;
    message?: MessageRecord;
    isNewConversation: boolean;
    baseUrl: string;
  }): Promise<void> {
    const { conversation, message, isNewConversation, baseUrl } = params;

    if (this.io) {
      if (message) {
        const frame = { conversationId: conversation.id, message, conversation };
        this.io.to(`conv:${conversation.id}`).emit('message:new', frame);
        this.io.to('admin').emit('message:new', frame);
        this.io.to(`customer:${conversation.customerId}`).emit('message:new', frame);
      } else {
        this.broadcastConversationUpdate(conversation);
      }
    }

    if (!message || message.senderRole === 'customer') {
      const note = messagingStore.addNotification({
        recipientRole: 'admin',
        recipientId: 'admin',
        conversationId: conversation.id,
        title: isNewConversation
          ? `New inquiry from ${conversation.customerName}`
          : `New message from ${conversation.customerName}`,
        body: message?.text || conversation.lastMessagePreview,
      });
      this.emitNotification(note);

      await emailService.notifyAdminNewActivity({
        conversationId: conversation.id,
        customerName: conversation.customerName,
        customerEmail: conversation.customerEmail,
        subject: conversation.subject,
        preview: message?.text || conversation.lastMessagePreview,
        isNewConversation,
      });
    } else if (message.senderRole === 'admin') {
      const note = messagingStore.addNotification({
        recipientRole: 'customer',
        recipientId: conversation.customerId,
        conversationId: conversation.id,
        title: `Reply from Yara Technologies`,
        body: message.text || conversation.lastMessagePreview,
      });
      this.emitNotification(note);

      // Email customer when offline
      if (!this.isCustomerOnline(conversation.customerId)) {
        await emailService.notifyCustomerOfflineReply({
          conversationId: conversation.id,
          customerEmail: conversation.customerEmail,
          customerName: conversation.customerName,
          subject: conversation.subject,
          preview: message.text || conversation.lastMessagePreview,
          accountUrl: `${baseUrl}/account?conversation=${encodeURIComponent(conversation.id)}`,
        });
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();

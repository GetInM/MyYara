import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  ConversationRecord,
  MessageRecord,
  NotificationRecord,
  SenderRole,
} from '../lib/messaging';

export type RealtimeConnectionState = 'disconnected' | 'connecting' | 'connected' | 'polling';

interface UseRealtimeChatOptions {
  authToken: string | null;
  activeConversationId: string | null;
  onMessageNew?: (payload: {
    conversationId: string;
    message: MessageRecord;
    conversation: ConversationRecord;
  }) => void;
  onConversationUpdated?: (conversation: ConversationRecord) => void;
  onMessagesRead?: (payload: {
    conversationId: string;
    readerRole: SenderRole;
    readAt: number;
    conversation: ConversationRecord;
  }) => void;
  onNotificationNew?: (notification: NotificationRecord) => void;
  onPollFallback?: () => void;
}

export function playSoftNotificationSound(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
    // Audio playback blocked before user gesture
  }
}

export function useRealtimeChat({
  authToken,
  activeConversationId,
  onMessageNew,
  onConversationUpdated,
  onMessagesRead,
  onNotificationNew,
  onPollFallback,
}: UseRealtimeChatOptions) {
  const socketRef = useRef<Socket | null>(null);
  const [connectionState, setConnectionState] = useState<RealtimeConnectionState>('disconnected');
  const [adminOnline, setAdminOnline] = useState<boolean>(false);
  const [onlineCustomerIds, setOnlineCustomerIds] = useState<string[]>([]);
  const [typingUsers, setTypingUsers] = useState<
    Record<string, { senderRole: SenderRole; senderName: string } | null>
  >({});

  const callbacksRef = useRef({
    onMessageNew,
    onConversationUpdated,
    onMessagesRead,
    onNotificationNew,
    onPollFallback,
  });
  callbacksRef.current = {
    onMessageNew,
    onConversationUpdated,
    onMessagesRead,
    onNotificationNew,
    onPollFallback,
  };

  useEffect(() => {
    if (!authToken) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setConnectionState('disconnected');
      setOnlineCustomerIds([]);
      setTypingUsers({});
      return;
    }

    setConnectionState('connecting');
    const socket = io('/', {
      path: '/socket.io',
      auth: { token: authToken },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1200,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionState('connected');
      if (activeConversationId) {
        socket.emit('conversation:join', activeConversationId);
      }
    });

    socket.on('disconnect', () => {
      setConnectionState('polling');
    });

    socket.on('connect_error', () => {
      setConnectionState('polling');
    });

    socket.on('presence:admin', (data: { online?: boolean }) => {
      setAdminOnline(Boolean(data?.online));
    });

    socket.on(
      'presence:snapshot',
      (data: { adminOnline?: boolean; onlineCustomerIds?: string[] }) => {
        if (typeof data?.adminOnline === 'boolean') setAdminOnline(data.adminOnline);
        if (Array.isArray(data?.onlineCustomerIds)) {
          setOnlineCustomerIds(data.onlineCustomerIds);
        }
      }
    );

    socket.on('presence:customer', (data: { customerId?: string; online?: boolean }) => {
      if (!data?.customerId) return;
      setOnlineCustomerIds((prev) => {
        const next = new Set(prev);
        if (data.online) next.add(data.customerId!);
        else next.delete(data.customerId!);
        return Array.from(next);
      });
    });

    socket.on(
      'message:new',
      (payload: {
        conversationId: string;
        message: MessageRecord;
        conversation: ConversationRecord;
      }) => {
        setTypingUsers((prev) => ({ ...prev, [payload.conversationId]: null }));
        callbacksRef.current.onMessageNew?.(payload);
      }
    );

    socket.on('conversation:updated', (payload: { conversation: ConversationRecord }) => {
      if (payload?.conversation) {
        callbacksRef.current.onConversationUpdated?.(payload.conversation);
      }
    });

    socket.on(
      'message:read',
      (payload: {
        conversationId: string;
        readerRole: SenderRole;
        readAt: number;
        conversation: ConversationRecord;
      }) => {
        callbacksRef.current.onMessagesRead?.(payload);
      }
    );

    socket.on('notification:new', (payload: { notification: NotificationRecord }) => {
      if (payload?.notification) {
        callbacksRef.current.onNotificationNew?.(payload.notification);
      }
    });

    socket.on(
      'typing:update',
      (payload: {
        conversationId: string;
        senderRole: SenderRole;
        senderName: string;
        isTyping: boolean;
      }) => {
        setTypingUsers((prev) => ({
          ...prev,
          [payload.conversationId]: payload.isTyping
            ? { senderRole: payload.senderRole, senderName: payload.senderName }
            : null,
        }));
      }
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [authToken]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !socket.connected || !activeConversationId) return;
    socket.emit('conversation:join', activeConversationId);
    return () => {
      socket.emit('conversation:leave', activeConversationId);
    };
  }, [activeConversationId, connectionState]);

  // Automatic polling fallback whenever Socket.IO is disconnected/reconnecting
  useEffect(() => {
    if (!authToken || connectionState === 'connected') return;
    const timer = window.setInterval(() => {
      callbacksRef.current.onPollFallback?.();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [authToken, connectionState]);

  const emitTyping = useCallback((conversationId: string, isTyping: boolean) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) return;
    socket.emit(isTyping ? 'typing:start' : 'typing:stop', { conversationId });
  }, []);

  const markReadSocket = useCallback((conversationId: string) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) return;
    socket.emit('conversation:read', { conversationId });
  }, []);

  return {
    connectionState,
    adminOnline,
    setAdminOnline,
    onlineCustomerIds,
    setOnlineCustomerIds,
    typingUsers,
    emitTyping,
    markReadSocket,
  };
}

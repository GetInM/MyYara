import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  LogOut,
  Mail,
  MessageSquare,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { NotificationBell } from '../components/NotificationBell';
import { useRealtimeChat, playSoftNotificationSound } from '../hooks/useRealtimeChat';
import type { PublicUser } from '../lib/auth';
import type { ContactInquiryRecord } from '../lib/contact';
import { formatCurrency } from '../lib/inventory';
import type {
  AttachedProductCard,
  ConversationRecord,
  ConversationThreadView,
  NotificationRecord,
} from '../lib/messaging';
import type { OrderRecord, ProductPublicView } from '../lib/types';
import { AccountAuthGate } from './AccountAuthGate';
import { CustomerChatWorkspace } from './CustomerChatWorkspace';

interface AccountPageProps {
  authUser: PublicUser | null;
  authToken: string | null;
  pendingProduct: ProductPublicView | null;
  pendingGeneralContact: boolean;
  initialConversationId: string | null;
  resetTokenFromUrl: string | null;
  liveMailConfigured: boolean;
  onAuthSuccess: (user: PublicUser, token: string) => void;
  onUserUpdated: (user: PublicUser) => void;
  onLogout: () => void;
  onConsumeIntent: () => void;
  onClearUrlTokens: () => void;
  onBackToServices: () => void;
  onInspectProduct: (productId: string) => void;
  onUnreadCountChange?: (count: number) => void;
}

export function AccountPage({
  authUser,
  authToken,
  pendingProduct,
  pendingGeneralContact,
  initialConversationId,
  resetTokenFromUrl,
  liveMailConfigured,
  onAuthSuccess,
  onUserUpdated,
  onLogout,
  onConsumeIntent,
  onClearUrlTokens,
  onBackToServices,
  onInspectProduct,
  onUnreadCountChange,
}: AccountPageProps) {
  const [accountTab, setAccountTab] = useState<'conversations' | 'inquiries' | 'profile'>(
    'conversations'
  );
  const [conversations, setConversations] = useState<
    Array<{ conversation: ConversationRecord; linkedProducts: AttachedProductCard[] }>
  >([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    initialConversationId
  );
  const [activeThread, setActiveThread] = useState<ConversationThreadView | null>(null);
  const [bookings, setBookings] = useState<OrderRecord[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  const intentHandledRef = useRef<string | null>(null);
  const isCustomerSignedIn = authUser?.role === 'customer' && Boolean(authToken);

  const activeConvIdRef = useRef<string | null>(activeConversationId);
  activeConvIdRef.current = activeConversationId;

  const markReadRest = useCallback(
    async (convId: string) => {
      if (!authToken) return;
      await fetch(`/api/conversations/${encodeURIComponent(convId)}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
    },
    [authToken]
  );

  const loadThread = useCallback(
    async (convId: string) => {
      if (!authToken || authUser?.role !== 'customer') return;
      setLoadingThread(true);
      try {
        const res = await fetch(`/api/conversations/${encodeURIComponent(convId)}`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.thread) {
          setActiveThread(data.thread);
          if (data.thread.conversation.unreadByCustomer > 0) {
            void markReadRest(convId);
            setConversations((prev) =>
              prev.map((item) =>
                item.conversation.id === convId
                  ? { ...item, conversation: { ...item.conversation, unreadByCustomer: 0 } }
                  : item
              )
            );
          }
        }
      } finally {
        setLoadingThread(false);
      }
    },
    [authToken, authUser?.role, markReadRest]
  );

  const loadOverview = useCallback(async () => {
    if (!authToken || authUser?.role !== 'customer') return;
    setLoadingOverview(true);
    try {
      const res = await fetch('/api/customer/overview', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setBookings(Array.isArray(data.bookings) ? data.bookings : []);
      setInquiries(Array.isArray(data.inquiries) ? data.inquiries : []);
      const convList = Array.isArray(data.conversations) ? data.conversations : [];
      setConversations(convList);
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      if (typeof data.adminOnline === 'boolean') {
        setAdminOnline(data.adminOnline);
      }
      if (!activeConvIdRef.current && convList.length > 0) {
        const firstId = convList[0].conversation.id;
        setActiveConversationId(firstId);
        void loadThread(firstId);
      } else if (activeConvIdRef.current) {
        void loadThread(activeConvIdRef.current);
      }
    } finally {
      setLoadingOverview(false);
    }
  }, [authToken, authUser?.role, loadThread]);

  const {
    connectionState,
    adminOnline,
    setAdminOnline,
    typingUsers,
    emitTyping,
  } = useRealtimeChat({
    authToken: isCustomerSignedIn ? authToken : null,
    activeConversationId,
    onMessageNew: ({ conversationId, message, conversation }) => {
      setConversations((prev) => {
        const idx = prev.findIndex((i) => i.conversation.id === conversationId);
        const nextList = [...prev];
        if (idx >= 0) {
          nextList[idx] = { ...nextList[idx], conversation };
        } else {
          nextList.unshift({ conversation, linkedProducts: [] });
        }
        nextList.sort((a, b) => b.conversation.lastMessageAt - a.conversation.lastMessageAt);
        return nextList;
      });

      if (activeConvIdRef.current === conversationId) {
        setActiveThread((prev) => {
          if (!prev) return prev;
          if (prev.messages.some((m) => m.id === message.id)) return prev;
          return {
            ...prev,
            conversation,
            messages: [...prev.messages, message],
          };
        });
        if (message.senderRole === 'admin') {
          void markReadRest(conversationId);
        }
      }

      if (message.senderRole === 'admin') {
        playSoftNotificationSound();
      }
    },
    onConversationUpdated: (conversation) => {
      setConversations((prev) =>
        prev.map((i) =>
          i.conversation.id === conversation.id ? { ...i, conversation } : i
        )
      );
      if (activeConvIdRef.current === conversation.id) {
        setActiveThread((prev) => (prev ? { ...prev, conversation } : prev));
      }
    },
    onMessagesRead: ({ conversationId, readerRole, readAt, conversation }) => {
      if (activeConvIdRef.current === conversationId) {
        setActiveThread((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            conversation,
            messages: prev.messages.map((m) =>
              m.senderRole !== readerRole && !m.readAt ? { ...m, readAt } : m
            ),
          };
        });
      }
    },
    onNotificationNew: (note) => {
      setNotifications((prev) => {
        if (prev.some((n) => n.id === note.id)) return prev;
        return [note, ...prev];
      });
    },
    onPollFallback: () => {
      void loadOverview();
    },
  });

  useEffect(() => {
    const unread = conversations.reduce((sum, c) => sum + c.conversation.unreadByCustomer, 0);
    onUnreadCountChange?.(unread);
  }, [conversations, onUnreadCountChange]);

  useEffect(() => {
    if (isCustomerSignedIn) {
      void loadOverview();
    } else {
      setConversations([]);
      setActiveThread(null);
      setActiveConversationId(null);
      setBookings([]);
      setInquiries([]);
      setNotifications([]);
      intentHandledRef.current = null;
    }
  }, [isCustomerSignedIn, loadOverview]);

  // Handle "Message admin" on a product or "Contact us" intent automatically once authenticated
  useEffect(() => {
    if (!isCustomerSignedIn || !authToken) return;
    if (!pendingProduct && !pendingGeneralContact) return;

    const intentKey = pendingProduct ? `prod:${pendingProduct.id}` : 'general';
    if (intentHandledRef.current === intentKey) return;
    intentHandledRef.current = intentKey;

    const createFromIntent = async () => {
      const res = await fetch('/api/conversations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(
          pendingProduct
            ? {
                productId: pendingProduct.id,
                subject: `Inquiry: ${pendingProduct.name}`,
              }
            : {
                subject: 'Contact Us — General Question',
                forceNew: true,
              }
        ),
      });
      if (res.ok) {
        const data = await res.json();
        const thread: ConversationThreadView | undefined = data.thread;
        if (thread) {
          setAccountTab('conversations');
          setActiveConversationId(thread.conversation.id);
          setActiveThread(thread);
          setConversations((prev) => {
            const exists = prev.some((c) => c.conversation.id === thread.conversation.id);
            const item = {
              conversation: thread.conversation,
              linkedProducts: thread.linkedProducts,
            };
            return exists
              ? prev.map((c) => (c.conversation.id === thread.conversation.id ? item : c))
              : [item, ...prev];
          });
        }
      }
      onConsumeIntent();
    };

    void createFromIntent();
  }, [authToken, isCustomerSignedIn, onConsumeIntent, pendingGeneralContact, pendingProduct]);

  const handleSelectConversation = (convId: string) => {
    setAccountTab('conversations');
    setActiveConversationId(convId);
    void loadThread(convId);
  };

  const handleStartGeneralThread = async (subject?: string) => {
    if (!authToken) return;
    const res = await fetch('/api/conversations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        subject: subject || 'Contact Us — General Inquiry',
        forceNew: true,
      }),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.thread) {
      setActiveConversationId(data.thread.conversation.id);
      setActiveThread(data.thread);
      setConversations((prev) => [
        { conversation: data.thread.conversation, linkedProducts: data.thread.linkedProducts },
        ...prev,
      ]);
    }
  };

  const handleSendMessage = async (
    conversationId: string,
    payload: { text: string; attachmentIds: string[] }
  ): Promise<{ ok: boolean; message?: string }> => {
    if (!authToken) return { ok: false, message: 'Not signed in.' };
    try {
      const res = await fetch(
        `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.message) {
        return { ok: false, message: data.message || 'Unable to send message.' };
      }
      setActiveThread((prev) => {
        if (!prev || prev.conversation.id !== conversationId) return prev;
        if (prev.messages.some((m) => m.id === data.message.id)) return prev;
        return {
          ...prev,
          conversation: data.conversation ?? prev.conversation,
          messages: [...prev.messages, data.message],
        };
      });
      if (data.conversation) {
        setConversations((prev) =>
          prev
            .map((c) =>
              c.conversation.id === conversationId
                ? { ...c, conversation: data.conversation }
                : c
            )
            .sort((a, b) => b.conversation.lastMessageAt - a.conversation.lastMessageAt)
        );
      }
      return { ok: true };
    } catch {
      return { ok: false, message: 'Network error while sending message.' };
    }
  };

  const handleMarkNotificationsRead = async () => {
    if (!authToken) return;
    await fetch('/api/notifications/read', {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const now = Date.now();
    setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? now })));
  };

  const handleResendVerification = async () => {
    if (!authToken) return;
    setProfileNotice(null);
    const res = await fetch('/api/auth/verify-email/resend', {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = await res.json();
    setProfileNotice(data.message || 'Verification email requested.');
  };

  const handlePreviewVerifyNow = async () => {
    if (!authToken) return;
    const res = await fetch('/api/auth/verify-email/preview', {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = await res.json();
    if (res.ok && data.user) {
      onUserUpdated(data.user);
      setProfileNotice('Email address verified.');
    }
  };

  const handleSendPasswordReset = async () => {
    if (!authUser) return;
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: authUser.email }),
    });
    const data = await res.json();
    setProfileNotice(data.message || 'Password reset link dispatched.');
  };

  const totalUnreadMessages = conversations.reduce(
    (sum, c) => sum + c.conversation.unreadByCustomer,
    0
  );

  return (
    <section
      aria-label="Customer Account Area"
      className="max-w-[1280px] mx-auto px-6 pt-8 pb-16 sm:pt-10 sm:pb-20"
    >
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBackToServices}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B8E] hover:text-[#002B6B] hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Services</span>
          </button>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#002B6B] tracking-tight text-balance">
            {isCustomerSignedIn ? `Welcome, ${authUser.fullName}` : 'Customer Account & Messaging'}
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            {isCustomerSignedIn
              ? 'Manage your live conversations with Yara Technologies, review ETB sprint bookings, and verify your profile.'
              : 'Sign in, register, request a magic link, or start an instant guest chat to talk with Abdulaziz Alemu directly.'}
          </p>
        </div>

        {isCustomerSignedIn && (
          <div className="flex items-center gap-2.5">
            <NotificationBell
              notifications={notifications}
              onSelectConversation={handleSelectConversation}
              onMarkAllRead={handleMarkNotificationsRead}
              label="Customer notifications"
            />
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </div>

      {!isCustomerSignedIn ? (
        <AccountAuthGate
          pendingProduct={pendingProduct}
          pendingGeneralContact={pendingGeneralContact}
          resetTokenFromUrl={resetTokenFromUrl}
          onAuthSuccess={onAuthSuccess}
          onClearUrlTokens={onClearUrlTokens}
        />
      ) : (
        <div className="space-y-6">
          {/* /account Sub-navigation Tabs */}
          <div className="inline-flex flex-wrap items-center gap-1.5 p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              data-testid="account-tab-conversations"
              onClick={() => setAccountTab('conversations')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                accountTab === 'conversations'
                  ? 'bg-[#003B8E] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#003B8E]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                My Conversations ({conversations.length})
                {totalUnreadMessages > 0 ? ` · ${totalUnreadMessages} unread` : ''}
              </span>
            </button>
            <button
              type="button"
              data-testid="account-tab-inquiries"
              onClick={() => setAccountTab('inquiries')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                accountTab === 'inquiries'
                  ? 'bg-[#003B8E] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#003B8E]'
              }`}
            >
              My Inquiries &amp; Bookings ({bookings.length + inquiries.length})
            </button>
            <button
              type="button"
              data-testid="account-tab-profile"
              onClick={() => setAccountTab('profile')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                accountTab === 'profile'
                  ? 'bg-[#003B8E] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#003B8E]'
              }`}
            >
              Profile &amp; Security
            </button>
          </div>

          {accountTab === 'conversations' && (
            <CustomerChatWorkspace
              conversations={conversations}
              activeThread={activeThread}
              activeConversationId={activeConversationId}
              loadingList={loadingOverview}
              loadingThread={loadingThread}
              authToken={authToken!}
              adminOnline={adminOnline}
              connectionState={connectionState}
              typingUser={
                activeConversationId ? typingUsers[activeConversationId] ?? null : null
              }
              onSelectConversation={handleSelectConversation}
              onStartGeneralThread={handleStartGeneralThread}
              onSendMessage={handleSendMessage}
              onTypingChange={emitTyping}
              onInspectProduct={onInspectProduct}
              onBrowseServices={onBackToServices}
            />
          )}

          {accountTab === 'inquiries' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <h2 className="text-lg font-bold text-[#002B6B]">
                  Confirmed ETB Bookings ({bookings.length})
                </h2>
                {bookings.length === 0 ? (
                  <p className="text-sm text-slate-600 bg-[#f8f9fa] border border-slate-200 rounded-xl p-5">
                    No confirmed sprint bookings yet. Reserve a service from the catalog to lock your slot.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {bookings.map((order) => (
                      <div
                        key={order.orderId}
                        className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <p className="text-xs font-mono text-slate-500">
                            Booking #{order.orderId} ·{' '}
                            {new Date(order.createdAt).toLocaleDateString()}
                          </p>
                          <p className="text-sm font-semibold text-slate-950">
                            {order.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                          </p>
                        </div>
                        <p className="font-mono tabular-nums text-sm font-bold text-[#002B6B]">
                          {formatCurrency(order.totals.totalCents)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-[#002B6B]">
                    Product Inquiries &amp; Threads ({conversations.length + inquiries.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountTab('conversations');
                      void handleStartGeneralThread('New Product Inquiry');
                    }}
                    className="text-xs font-semibold text-[#003B8E] hover:underline cursor-pointer"
                  >
                    New Chat Inquiry →
                  </button>
                </div>

                {conversations.length === 0 && inquiries.length === 0 ? (
                  <p className="text-sm text-slate-600 bg-[#f8f9fa] border border-slate-200 rounded-xl p-5">
                    No product inquiries submitted yet. Start a conversation from any service card.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {conversations.map(({ conversation: conv }) => (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => handleSelectConversation(conv.id)}
                        className="w-full text-left border border-slate-200 hover:border-[#003B8E] rounded-xl p-4 space-y-1 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#002B6B]">
                            {conv.subject}
                          </span>
                          <span className="text-xs font-semibold text-[#C2410C] capitalize">
                            {conv.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-1">
                          {conv.lastMessagePreview}
                        </p>
                      </button>
                    ))}
                    {inquiries.map((inq) => (
                      <div
                        key={inq.inquiryId}
                        className="border border-slate-200 rounded-xl p-4 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono text-slate-500">
                            {inq.inquiryId} · {inq.topic}
                          </span>
                          <span className="font-semibold text-[#C2410C] capitalize">
                            {inq.status || 'new'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700">{inq.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {accountTab === 'profile' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <article className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#003B8E]">
                    <UserCheck className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#C2410C]">
                      {authUser.isGuest ? 'Guest Chat Session' : 'Registered Customer'}
                    </p>
                    <h2 className="text-lg font-bold text-[#002B6B]">{authUser.fullName}</h2>
                  </div>
                </div>

                <dl className="space-y-3 text-sm">
                  <div className="flex items-center gap-2.5 text-slate-700">
                    <Mail className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                    <dd className="break-all">{authUser.email}</dd>
                  </div>
                  {authUser.phone && (
                    <div className="flex items-center gap-2.5 text-slate-700">
                      <Phone className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                      <dd className="font-mono tabular-nums">{authUser.phone}</dd>
                    </div>
                  )}
                  {authUser.company && (
                    <div className="flex items-center gap-2.5 text-slate-700">
                      <Building2 className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                      <dd>{authUser.company}</dd>
                    </div>
                  )}
                </dl>
              </article>

              <article className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#003B8E]" aria-hidden="true" />
                  <h2 className="text-lg font-bold text-[#002B6B]">
                    Email Verification &amp; Security
                  </h2>
                </div>

                {profileNotice && (
                  <p className="text-xs font-medium text-[#002B6B] bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5">
                    {profileNotice}
                  </p>
                )}

                <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">Email Status</span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        authUser.emailVerified ? 'text-emerald-700' : 'text-[#C2410C]'
                      }`}
                    >
                      {authUser.emailVerified && (
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {authUser.emailVerified
                          ? 'Verified'
                          : authUser.isGuest
                          ? 'Guest Email (Unverified)'
                          : 'Pending Verification'}
                      </span>
                    </span>
                  </div>

                  {!authUser.emailVerified && !authUser.isGuest && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-[#003B8E] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
                      >
                        Resend Verification Email
                      </button>
                      {!liveMailConfigured && (
                        <button
                          type="button"
                          onClick={handlePreviewVerifyNow}
                          className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg cursor-pointer"
                        >
                          Confirm Verification (Preview)
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {!authUser.isGuest && (
                  <div className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">Password Reset</p>
                      <p className="text-xs text-slate-500">
                        Send a one-time password reset link to {authUser.email}.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSendPasswordReset}
                      className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-blue-50 hover:text-[#003B8E] rounded-lg cursor-pointer shrink-0"
                    >
                      Send Reset Link
                    </button>
                  </div>
                )}
              </article>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

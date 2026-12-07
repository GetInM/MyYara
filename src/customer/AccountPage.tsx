import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageSquare,
  Package,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { NotificationBell } from '../components/NotificationBell';
import { ReceiptViewerButton } from '../components/ReceiptViewerButton';
import { useRealtimeChat, playSoftNotificationSound } from '../hooks/useRealtimeChat';
import type { PublicUser } from '../lib/auth';
import type { ContactInquiryRecord } from '../lib/contact';
import { formatCurrency, normalizeWooOrderStatus, WOO_ORDER_STATUS_META } from '../lib/inventory';
import type {
  AttachedProductCard,
  ConversationRecord,
  ConversationThreadView,
  NotificationRecord,
} from '../lib/messaging';
import type { OrderRecord, ProductPublicView, WooDownloadItem } from '../lib/types';
import { AccountAuthGate } from './AccountAuthGate';
import { CustomerChatWorkspace } from './CustomerChatWorkspace';

type AccountSection = 'dashboard' | 'orders' | 'downloads' | 'conversations' | 'details';

interface AccountPageProps {
  authUser: PublicUser | null;
  authToken: string | null;
  pendingProduct: ProductPublicView | null;
  pendingGeneralContact: boolean;
  pendingInitialText?: string | null;
  initialConversationId: string | null;
  initialSection?: AccountSection;
  resetTokenFromUrl: string | null;
  liveMailConfigured: boolean;
  onAuthSuccess: (user: PublicUser, token: string) => void;
  onUserUpdated: (user: PublicUser) => void;
  onLogout: () => void;
  onConsumeIntent: () => void;
  onClearUrlTokens: () => void;
  onBackToServices: () => void;
  onOpenAdminInbox: () => void;
  onInspectProduct: (productId: string) => void;
  onUnreadCountChange?: (count: number) => void;
}

export function AccountPage({
  authUser,
  authToken,
  pendingProduct,
  pendingGeneralContact,
  pendingInitialText = null,
  initialConversationId,
  initialSection = 'conversations',
  resetTokenFromUrl,
  liveMailConfigured,
  onAuthSuccess,
  onUserUpdated,
  onLogout,
  onConsumeIntent,
  onClearUrlTokens,
  onBackToServices,
  onOpenAdminInbox,
  onInspectProduct,
  onUnreadCountChange,
}: AccountPageProps) {
  const [accountTab, setAccountTab] = useState<AccountSection>(initialSection);
  const [conversations, setConversations] = useState<
    Array<{ conversation: ConversationRecord; linkedProducts: AttachedProductCard[] }>
  >([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    initialConversationId
  );
  const [activeThread, setActiveThread] = useState<ConversationThreadView | null>(null);
  const [bookings, setBookings] = useState<OrderRecord[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<WooDownloadItem[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  const intentHandledRef = useRef<string | null>(null);
  const isCustomerSignedIn = authUser?.role === 'customer' && Boolean(authToken);
  const isGuestSession = authUser?.role === 'customer' && Boolean(authUser.isGuest);

  const activeConvIdRef = useRef<string | null>(activeConversationId);
  activeConvIdRef.current = activeConversationId;

  useEffect(() => {
    setAccountTab(initialSection);
  }, [initialSection]);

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
      setDownloads(Array.isArray(data.downloads) ? data.downloads : []);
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
        if (message.privateDownload?.url) {
          void loadOverview();
        }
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
      setDownloads([]);
      setInquiries([]);
      setNotifications([]);
      intentHandledRef.current = null;
    }
  }, [isCustomerSignedIn, loadOverview]);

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
                initialText: pendingInitialText || undefined,
              }
            : {
                subject: 'Contact Us — General Question',
                initialText: pendingInitialText || undefined,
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
  }, [
    authToken,
    isCustomerSignedIn,
    onConsumeIntent,
    pendingGeneralContact,
    pendingInitialText,
    pendingProduct,
  ]);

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
      setAccountTab('conversations');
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

  const selectedOrder = bookings.find((b) => b.orderId === selectedOrderId) ?? null;

  return (
    <section
      aria-label="Customer My Account"
      className="max-w-[1280px] mx-auto px-6 pt-8 pb-16 sm:pt-10 sm:pb-20"
    >
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          {!isGuestSession && authUser?.role !== 'admin' && (
            <button
              type="button"
              onClick={onBackToServices}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B8E] hover:text-[#002B6B] hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Return to Shop</span>
            </button>
          )}
          <h1 className="text-3xl font-bold text-[#002B6B] tracking-tight text-balance">
            {isGuestSession
              ? `Guest Messaging — ${authUser.fullName}`
              : isCustomerSignedIn
              ? 'My Account'
              : 'Customer Account & Messaging'}
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            {isGuestSession
              ? 'Guests can message Abdulaziz Alemu directly without logging in. Sign in or create a Customer account to unlock Shop, Orders, Downloads, and Checkout.'
              : isCustomerSignedIn
              ? 'Manage your Yara orders, project deliverables, direct messages with Yara Technologies, and security settings.'
              : 'Sign in or create an account to manage orders and conversations.'}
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
            {isGuestSession && (
              <button
                type="button"
                data-testid="guest-unlock-portal-btn"
                onClick={onLogout}
                className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer"
              >
                Sign In / Create Account
              </button>
            )}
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

      {authUser?.role === 'admin' ? (
        <div
          data-testid="admin-customer-blocked"
          className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-5"
        >
          <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
            <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-[#C2410C] shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-[#002B6B]">
                Customer Portal Restricted for Admin
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                You are signed in as an administrator ({authUser.email}). Admin accounts cannot sign up as a customer or send storefront customer messages.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenAdminInbox}
              className="min-h-[42px] px-5 py-2 text-xs sm:text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer"
            >
              Open Admin Console
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              Sign Out of Admin
            </button>
          </div>
        </div>
      ) : !isCustomerSignedIn ? (
        <AccountAuthGate
          pendingProduct={pendingProduct}
          pendingGeneralContact={pendingGeneralContact}
          resetTokenFromUrl={resetTokenFromUrl}
          onAuthSuccess={onAuthSuccess}
          onClearUrlTokens={onClearUrlTokens}
        />
      ) : isGuestSession ? (
        /* Guests see ONLY their isolated direct messaging chat */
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
          isGuest
          onRequestFullSignup={onLogout}
        />
      ) : (
        /* Registered Customer: Classic WooCommerce My Account Left Sidebar + Content */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          <nav
            aria-label="My Account Navigation"
            className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100"
          >
            {(
              [
                ['dashboard', 'Dashboard', LayoutDashboard],
                ['orders', `Orders (${bookings.length})`, Package],
                ['downloads', `Downloads (${downloads.length})`, Download],
                [
                  'conversations',
                  `Conversations (${conversations.length})${totalUnreadMessages > 0 ? ` · ${totalUnreadMessages}` : ''}`,
                  MessageSquare,
                ],
                ['details', 'Account details', UserCheck],
              ] as const
            ).map(([key, label, Icon]) => {
              const active = accountTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  data-testid={`account-nav-${key}`}
                  onClick={() => setAccountTab(key)}
                  className={`w-full px-4 py-3.5 flex items-center gap-3 text-left text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#003B8E] text-white'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-[#003B8E]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={onLogout}
              className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-xs sm:text-sm font-semibold text-slate-600 hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </nav>

          <div className="lg:col-span-9 min-w-0">
            {accountTab === 'dashboard' && (
              <div data-testid="woo-account-dashboard" className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="space-y-2">
                  <p className="text-sm text-slate-700">
                    Hello <strong className="text-[#002B6B]">{authUser.fullName}</strong> (not {authUser.fullName}?{' '}
                    <button type="button" onClick={onLogout} className="text-[#003B8E] underline cursor-pointer">
                      Sign out
                    </button>
                    )
                  </p>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    From your account dashboard you can view your{' '}
                    <button type="button" onClick={() => setAccountTab('orders')} className="text-[#003B8E] font-medium underline cursor-pointer">
                      recent orders
                    </button>
                    , access{' '}
                    <button type="button" onClick={() => setAccountTab('downloads')} className="text-[#003B8E] font-medium underline cursor-pointer">
                      deliverable downloads
                    </button>
                    , chat with{' '}
                    <button type="button" onClick={() => setAccountTab('conversations')} className="text-[#003B8E] font-medium underline cursor-pointer">
                      Abdulaziz Alemu
                    </button>
                    , and manage your{' '}
                    <button type="button" onClick={() => setAccountTab('details')} className="text-[#003B8E] font-medium underline cursor-pointer">
                      account details
                    </button>
                    .
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="border border-slate-200 rounded-xl p-4 space-y-1">
                    <p className="text-xs text-slate-500">Placed Orders</p>
                    <p className="font-mono tabular-nums text-2xl font-bold text-[#002B6B]">
                      {bookings.length}
                    </p>
                  </div>
                  <div className="border border-slate-200 rounded-xl p-4 space-y-1">
                    <p className="text-xs text-slate-500">Available Downloads</p>
                    <p className="font-mono tabular-nums text-2xl font-bold text-[#003B8E]">
                      {downloads.length}
                    </p>
                  </div>
                  <div className="border border-slate-200 rounded-xl p-4 space-y-1">
                    <p className="text-xs text-slate-500">Unread Admin Replies</p>
                    <p className="font-mono tabular-nums text-2xl font-bold text-[#C2410C]">
                      {totalUnreadMessages}
                    </p>
                  </div>
                </div>

                {/* WooCommerce Customer Get Started Guide */}
                <div className="pt-5 border-t border-slate-100 space-y-3">
                  <h2 className="text-sm font-bold text-[#002B6B]">
                    Get Started with Yara Engineering Services
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <button
                      type="button"
                      onClick={onBackToServices}
                      className="text-left p-4 rounded-xl bg-[#f8f9fa] border border-slate-200 hover:border-[#003B8E] transition-colors space-y-1.5 cursor-pointer"
                    >
                      <p className="font-semibold text-[#C2410C]">01. Pick a Service Model</p>
                      <p className="font-semibold text-slate-900">Browse Bookings, Plugins &amp; APIs</p>
                      <p className="text-slate-600 leading-relaxed">
                        Filter by category or service type and reserve a 10-minute engineering sprint hold.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountTab('orders')}
                      className="text-left p-4 rounded-xl bg-[#f8f9fa] border border-slate-200 hover:border-[#003B8E] transition-colors space-y-1.5 cursor-pointer"
                    >
                      <p className="font-semibold text-[#C2410C]">02. Coupons &amp; ETB Order</p>
                      <p className="font-semibold text-slate-900">Apply YARA10 or STARTUP5</p>
                      <p className="text-slate-600 leading-relaxed">
                        Track order transitions from Processing to Completed with full timeline notes.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountTab('conversations')}
                      className="text-left p-4 rounded-xl bg-[#f8f9fa] border border-slate-200 hover:border-[#003B8E] transition-colors space-y-1.5 cursor-pointer"
                    >
                      <p className="font-semibold text-[#C2410C]">03. Direct Admin Collaboration</p>
                      <p className="font-semibold text-slate-900">Message Abdulaziz Alemu</p>
                      <p className="text-slate-600 leading-relaxed">
                        Share specs or PDFs live and unlock private release bundles in Downloads.
                      </p>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {accountTab === 'orders' && (
              <div data-testid="woo-account-orders" className="space-y-5">
                {selectedOrder && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                      <div>
                        <p className="text-xs font-mono text-slate-500">
                          Order #{selectedOrder.orderId} ·{' '}
                          {new Date(selectedOrder.createdAt).toLocaleString()}
                        </p>
                        <h2 className="text-lg font-bold text-[#002B6B]">
                          Status:{' '}
                          {
                            (
                              WOO_ORDER_STATUS_META[
                                normalizeWooOrderStatus(selectedOrder.status)
                              ] ?? { label: selectedOrder.status }
                            ).label
                          }
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedOrderId(null)}
                        className="text-xs font-semibold text-slate-600 hover:underline cursor-pointer"
                      >
                        Close details
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100 text-sm">
                      {selectedOrder.items.map((it) => (
                        <div key={it.productId} className="py-2.5 flex justify-between gap-4">
                          <span>
                            <strong>{it.name}</strong> × {it.qty}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatCurrency(it.lineTotalCents)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {selectedOrder.payment && (
                      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                        <div className="space-y-0.5">
                          <p>
                            Payment:{' '}
                            <strong className="text-slate-900">
                              {selectedOrder.payment.method === 'bank_transfer'
                                ? selectedOrder.paymentMethodTitle ||
                                  `Bank Transfer — ${selectedOrder.payment.bankChannel ?? selectedOrder.payment.brand}`
                                : `${selectedOrder.payment.brand} •••• ${selectedOrder.payment.last4}`}
                            </strong>
                          </p>
                          {selectedOrder.payment.transferReference && (
                            <p>
                              Reference:{' '}
                              <span className="font-mono font-semibold text-slate-900">
                                {selectedOrder.payment.transferReference}
                              </span>
                            </p>
                          )}
                        </div>
                        {selectedOrder.payment.receipt && (
                          <ReceiptViewerButton
                            receipt={selectedOrder.payment.receipt}
                            authToken={authToken}
                            compact
                          />
                        )}
                      </div>
                    )}

                    {selectedOrder.orderNotes && selectedOrder.orderNotes.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                          Order Updates &amp; Notes
                        </h3>
                        <ul className="space-y-2 text-xs">
                          {selectedOrder.orderNotes
                            .filter((n) => n.customerVisible)
                            .map((note) => (
                              <li
                                key={note.id}
                                className="bg-[#f8f9fa] border border-slate-200 rounded-lg p-3 space-y-1"
                              >
                                <p className="text-slate-500 font-mono">
                                  {new Date(note.createdAt).toLocaleString()} · {note.author}
                                </p>
                                <p className="text-slate-800">{note.note}</p>
                              </li>
                            ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                  {bookings.length === 0 ? (
                    <div className="p-8 text-center space-y-3">
                      <p className="text-sm text-slate-600">
                        No order has been made yet.
                      </p>
                      <button
                        type="button"
                        onClick={onBackToServices}
                        className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg cursor-pointer"
                      >
                        Browse products
                      </button>
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#f8f9fa] border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Order</th>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4">Total</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {bookings.map((order) => {
                          const st = normalizeWooOrderStatus(order.status);
                          const label = WOO_ORDER_STATUS_META[st]?.label ?? st;
                          return (
                            <tr key={order.orderId} className="hover:bg-slate-50/70">
                              <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#002B6B]">
                                #{order.orderId}
                              </td>
                              <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums">
                                {new Date(order.createdAt).toLocaleDateString()}
                              </td>
                              <td className="py-3.5 px-4 text-xs font-semibold text-[#003B8E]">
                                {label}
                              </td>
                              <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-slate-900">
                                {formatCurrency(order.totals.totalCents)}
                              </td>
                              <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedOrderId(
                                      selectedOrderId === order.orderId ? null : order.orderId
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#003B8E] bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{selectedOrderId === order.orderId ? 'Hide' : 'View'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleStartGeneralThread(`Order #${order.orderId} Support`)
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#C2410C] bg-orange-50 hover:bg-orange-100 rounded-md cursor-pointer"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Ask Admin</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {accountTab === 'downloads' && (
              <div data-testid="woo-account-downloads" className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                {downloads.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <p className="text-sm font-semibold text-slate-900">No downloads available yet.</p>
                    <p className="text-xs text-slate-600">
                      Deliverables unlock here automatically when your Yara order is marked Completed or when Admin shares a private deliverable link in chat.
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#f8f9fa] border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">Deliverable</th>
                        <th className="py-3 px-4">Source</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4 text-right">Download</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {downloads.map((dl) => (
                        <tr key={dl.id}>
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-950">{dl.title}</p>
                            {dl.note && <p className="text-xs text-slate-500">{dl.note}</p>}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600">
                            {dl.orderId ? `Order #${dl.orderId}` : 'Admin Direct Share'}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-500 tabular-nums">
                            {new Date(dl.grantedAt).toLocaleDateString()}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <a
                              href={dl.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg"
                            >
                              <span>Access Link</span>
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {accountTab === 'conversations' && (
              <div className="space-y-5">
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

                {inquiries.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                    <h3 className="text-sm font-bold text-[#002B6B]">
                      Submitted Contact Form Inquiries ({inquiries.length})
                    </h3>
                    <div className="space-y-2">
                      {inquiries.map((inq) => (
                        <div key={inq.inquiryId} className="border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                          <p className="font-mono text-slate-500">
                            {inq.inquiryId} · {inq.topic} · {inq.status || 'new'}
                          </p>
                          <p className="text-slate-700">{inq.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {accountTab === 'details' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <article className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                  <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#003B8E]">
                      <UserCheck className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#C2410C]">Registered Customer</p>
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

                <article className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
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
                          {authUser.emailVerified ? 'Verified' : 'Pending Verification'}
                        </span>
                      </span>
                    </div>

                    {!authUser.emailVerified && (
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

                  <div className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">Password Reset</p>
                      <p className="text-xs text-slate-500">
                        Send a one-time reset link to {authUser.email}.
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
                </article>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

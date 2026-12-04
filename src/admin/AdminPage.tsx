import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { NotificationBell } from '../components/NotificationBell';
import { useRealtimeChat, playSoftNotificationSound } from '../hooks/useRealtimeChat';
import {
  validateAdminClaimInput,
  validateNewServiceInput,
  type PublicUser,
} from '../lib/auth';
import { formatCurrency } from '../lib/inventory';
import type {
  AttachedProductCard,
  ConversationRecord,
  ConversationStatus,
  ConversationThreadView,
  NotificationRecord,
  QuickReplyTemplate,
} from '../lib/messaging';
import type { OrderRecord, ProductCategory, ProductPublicView } from '../lib/types';
import { AdminMessagesInbox } from './AdminMessagesInbox';

interface EmailOutboxLog {
  id: string;
  to: string;
  subject: string;
  text: string;
  kind: string;
  actionUrl?: string;
  deliveryStatus: string;
  createdAt: number;
}

interface AdminPageProps {
  authUser: PublicUser | null;
  authToken: string | null;
  sessionId: string;
  onAuthSuccess: (user: PublicUser, token: string) => void;
  onLogout: () => void;
  onBackToServices: () => void;
  onCatalogMutated: () => Promise<void>;
  onUnreadCountChange?: (count: number) => void;
}

const SERVICE_CATEGORIES: ProductCategory[] = [
  'Software & Web Apps',
  'Browser Extensions & Plugins',
  'APIs, Cloud & Integrations',
  'AI Systems & Automations',
  'UI/UX & Productivity Systems',
  'Maintenance & Retainers',
];

export function AdminPage({
  authUser,
  authToken,
  sessionId,
  onAuthSuccess,
  onLogout,
  onBackToServices,
  onCatalogMutated,
  onUnreadCountChange,
}: AdminPageProps) {
  const [adminStatus, setAdminStatus] = useState<{
    envConfigured: boolean;
    adminClaimed: boolean;
  } | null>(null);

  const [claimForm, setClaimForm] = useState({
    fullName: 'Abdulaziz Alemu',
    email: 'abdulazizalemu0@gmail.com',
    password: '',
  });
  const [loginForm, setLoginForm] = useState({
    email: 'abdulazizalemu0@gmail.com',
    password: '',
  });
  const [authErrors, setAuthErrors] = useState<Record<string, string>>({});
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<
    'messages' | 'services' | 'orders' | 'customers' | 'emails'
  >('messages');

  const [services, setServices] = useState<ProductPublicView[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [customers, setCustomers] = useState<PublicUser[]>([]);
  const [conversations, setConversations] = useState<
    Array<{ conversation: ConversationRecord; linkedProducts: AttachedProductCard[] }>
  >([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeThread, setActiveThread] = useState<ConversationThreadView | null>(null);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [quickReplies, setQuickReplies] = useState<QuickReplyTemplate[]>([]);
  const [emailOutbox, setEmailOutbox] = useState<EmailOutboxLog[]>([]);
  const [liveMailConfigured, setLiveMailConfigured] = useState(false);

  // Filters for Messages Inbox
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ConversationStatus>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [productFilter, setProductFilter] = useState('');

  // Alerts
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const [overviewLoading, setOverviewLoading] = useState(false);
  const [bannerNote, setBannerNote] = useState<string | null>(null);

  // Service creation & inline edits
  const [newService, setNewService] = useState({
    name: '',
    category: SERVICE_CATEGORIES[0] as ProductCategory,
    sku: '',
    edition: 'Listed Offer',
    priceEtb: '25000',
    slots: '5',
    leadTime: '7–14 days delivery',
    tagline: '',
    description: '',
  });
  const [serviceErrors, setServiceErrors] = useState<Record<string, string>>({});
  const [serviceBusy, setServiceBusy] = useState(false);
  const [draftRows, setDraftRows] = useState<
    Record<string, { priceEtb: string; totalStock: string }>
  >({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);

  const isAdminSignedIn = authUser?.role === 'admin' && Boolean(authToken);
  const activeConvIdRef = useRef<string | null>(activeConversationId);
  activeConvIdRef.current = activeConversationId;

  const markReadAdmin = useCallback(
    async (convId: string) => {
      if (!authToken) return;
      await fetch(`/api/admin/conversations/${encodeURIComponent(convId)}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
    },
    [authToken]
  );

  const loadThread = useCallback(
    async (convId: string) => {
      if (!authToken || authUser?.role !== 'admin') return;
      const res = await fetch(`/api/admin/conversations/${encodeURIComponent(convId)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.thread) {
        setActiveThread(data.thread);
        if (data.thread.conversation.unreadByAdmin > 0) {
          void markReadAdmin(convId);
          setConversations((prev) =>
            prev.map((item) =>
              item.conversation.id === convId
                ? { ...item, conversation: { ...item.conversation, unreadByAdmin: 0 } }
                : item
            )
          );
        }
      }
    },
    [authToken, authUser?.role, markReadAdmin]
  );

  const loadOverview = useCallback(async () => {
    if (!authToken || authUser?.role !== 'admin') return;
    setOverviewLoading(true);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'X-Session-Id': sessionId,
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      const svcs: ProductPublicView[] = Array.isArray(data.services) ? data.services : [];
      setServices(svcs);
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setCustomers(Array.isArray(data.customers) ? data.customers : []);
      const convList = Array.isArray(data.conversations) ? data.conversations : [];
      setConversations(convList);
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setQuickReplies(Array.isArray(data.quickReplies) ? data.quickReplies : []);
      setEmailOutbox(Array.isArray(data.emailOutbox) ? data.emailOutbox : []);
      setLiveMailConfigured(Boolean(data.liveMailConfigured));
      if (Array.isArray(data.onlineCustomerIds)) {
        setOnlineCustomerIds(data.onlineCustomerIds);
      }

      const drafts: Record<string, { priceEtb: string; totalStock: string }> = {};
      for (const s of svcs) {
        drafts[s.id] = {
          priceEtb: String(Math.round(s.priceCents / 100)),
          totalStock: String(s.totalStock),
        };
      }
      setDraftRows(drafts);

      if (!activeConvIdRef.current && convList.length > 0) {
        const firstId = convList[0].conversation.id;
        setActiveConversationId(firstId);
        void loadThread(firstId);
      } else if (activeConvIdRef.current) {
        void loadThread(activeConvIdRef.current);
      }
    } finally {
      setOverviewLoading(false);
    }
  }, [authToken, authUser?.role, loadThread, sessionId]);

  const {
    connectionState,
    onlineCustomerIds,
    setOnlineCustomerIds,
    typingUsers,
    emitTyping,
  } = useRealtimeChat({
    authToken: isAdminSignedIn ? authToken : null,
    activeConversationId,
    onMessageNew: ({ conversationId, message, conversation }) => {
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.conversation.id === conversationId);
        const next = [...prev];
        if (idx >= 0) {
          next[idx] = { ...next[idx], conversation };
        } else {
          next.unshift({ conversation, linkedProducts: [] });
        }
        next.sort((a, b) => b.conversation.lastMessageAt - a.conversation.lastMessageAt);
        return next;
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
        if (message.senderRole === 'customer') {
          void markReadAdmin(conversationId);
        }
      }

      if (message.senderRole === 'customer') {
        if (soundEnabled) playSoftNotificationSound();
        if (
          browserAlertsEnabled &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted' &&
          document.visibilityState === 'hidden'
        ) {
          new Notification(`New message from ${conversation.customerName}`, {
            body: message.text || conversation.lastMessagePreview,
          });
        }
      }
    },
    onConversationUpdated: (conversation) => {
      setConversations((prev) => {
        const idx = prev.findIndex((i) => i.conversation.id === conversation.id);
        if (idx === -1) return [{ conversation, linkedProducts: [] }, ...prev];
        return prev.map((i) =>
          i.conversation.id === conversation.id ? { ...i, conversation } : i
        );
      });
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

  const unreadMessagesCount = conversations.reduce(
    (sum, c) => sum + c.conversation.unreadByAdmin,
    0
  );

  useEffect(() => {
    onUnreadCountChange?.(unreadMessagesCount);
  }, [unreadMessagesCount, onUnreadCountChange]);

  const loadAdminStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status');
      if (res.ok) {
        const data = await res.json();
        setAdminStatus(data);
      }
    } catch {
      // Ignore transient status error
    }
  }, []);

  useEffect(() => {
    void loadAdminStatus();
  }, [loadAdminStatus]);

  useEffect(() => {
    if (isAdminSignedIn) {
      void loadOverview();
    }
  }, [isAdminSignedIn, loadOverview]);

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);
    const errors = validateAdminClaimInput(claimForm);
    if (Object.keys(errors).length > 0) {
      setAuthErrors(errors);
      setAuthMessage('Please complete all required admin setup fields.');
      return;
    }

    setAuthErrors({});
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(claimForm),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        if (data.errors) setAuthErrors(data.errors);
        setAuthMessage(data.message || 'Unable to claim admin account.');
        void loadAdminStatus();
        return;
      }
      onAuthSuccess(data.user, data.token);
      setClaimForm((prev) => ({ ...prev, password: '' }));
      void loadAdminStatus();
    } catch {
      setAuthMessage('Network error during admin setup.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);
    if (!loginForm.password.trim()) {
      setAuthErrors({ password: 'Enter the admin passcode.' });
      return;
    }

    setAuthErrors({});
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginForm),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        setAuthMessage(data.message || 'Invalid admin credentials.');
        return;
      }
      onAuthSuccess(data.user, data.token);
      setLoginForm((prev) => ({ ...prev, password: '' }));
    } catch {
      setAuthMessage('Network error while signing in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSelectConversation = (convId: string) => {
    setActiveTab('messages');
    setActiveConversationId(convId);
    void loadThread(convId);
  };

  const handleSendAdminMessage = async (
    conversationId: string,
    payload: {
      text: string;
      attachmentIds: string[];
      attachProductId?: string;
      privateDownload?: { title?: string; url?: string; note?: string };
    }
  ): Promise<{ ok: boolean; message?: string }> => {
    if (!authToken) return { ok: false, message: 'Admin session expired.' };
    try {
      const res = await fetch(
        `/api/admin/conversations/${encodeURIComponent(conversationId)}/messages`,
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
        return { ok: false, message: data.message || 'Unable to send reply.' };
      }
      setActiveThread((prev) => {
        if (!prev || prev.conversation.id !== conversationId) return prev;
        const already = prev.messages.some((m) => m.id === data.message.id);
        return {
          ...prev,
          conversation: data.conversation ?? prev.conversation,
          linkedProducts: data.linkedProducts ?? prev.linkedProducts,
          messages: already ? prev.messages : [...prev.messages, data.message],
        };
      });
      if (data.conversation) {
        setConversations((prev) =>
          prev
            .map((c) =>
              c.conversation.id === conversationId
                ? {
                    ...c,
                    conversation: data.conversation,
                    linkedProducts: data.linkedProducts ?? c.linkedProducts,
                  }
                : c
            )
            .sort((a, b) => b.conversation.lastMessageAt - a.conversation.lastMessageAt)
        );
      }
      return { ok: true };
    } catch {
      return { ok: false, message: 'Network error while sending reply.' };
    }
  };

  const handleUpdateConversationStatus = async (
    conversationId: string,
    status: ConversationStatus
  ) => {
    if (!authToken) return;
    const res = await fetch(`/api/admin/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = await res.json();
      setActiveThread((prev) =>
        prev && prev.conversation.id === conversationId
          ? { ...prev, conversation: data.conversation }
          : prev
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.conversation.id === conversationId
            ? { ...c, conversation: data.conversation }
            : c
        )
      );
    }
  };

  const handleAddInternalNote = async (conversationId: string, text: string) => {
    if (!authToken) return;
    const res = await fetch(
      `/api/admin/conversations/${encodeURIComponent(conversationId)}/notes`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ text }),
      }
    );
    if (res.ok) {
      const data = await res.json();
      setActiveThread((prev) =>
        prev && prev.conversation.id === conversationId
          ? { ...prev, internalNotes: [data.note, ...(prev.internalNotes ?? [])] }
          : prev
      );
    }
  };

  const handleAddQuickReply = async (input: {
    title: string;
    category: string;
    body: string;
  }) => {
    if (!authToken) return;
    const res = await fetch('/api/admin/quick-replies', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(input),
    });
    if (res.ok) {
      const data = await res.json();
      setQuickReplies((prev) => [data.template, ...prev]);
    }
  };

  const handleDeleteQuickReply = async (id: string) => {
    if (!authToken) return;
    const res = await fetch(`/api/admin/quick-replies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setQuickReplies((prev) => prev.filter((q) => q.id !== id));
    }
  };

  const handleEnableBrowserAlerts = async () => {
    if (typeof Notification === 'undefined') return;
    const permission = await Notification.requestPermission();
    setBrowserAlertsEnabled(permission === 'granted');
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

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setBannerNote(null);

    const payload = {
      name: newService.name,
      category: newService.category,
      sku: newService.sku,
      edition: newService.edition,
      priceEtb: Number(newService.priceEtb),
      slots: Number(newService.slots),
      leadTime: newService.leadTime,
      tagline: newService.tagline,
      description: newService.description,
    };

    const errors = validateNewServiceInput(payload);
    if (Object.keys(errors).length > 0) {
      setServiceErrors(errors);
      return;
    }

    setServiceErrors({});
    setServiceBusy(true);
    try {
      const res = await fetch('/api/admin/services', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'X-Session-Id': sessionId,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.errors) setServiceErrors(data.errors);
        setBannerNote(data.message || 'Could not publish new service listing.');
        return;
      }
      setBannerNote(`Published "${data.product?.name}" to ${data.product?.category}.`);
      setNewService({
        name: '',
        category: SERVICE_CATEGORIES[0],
        sku: '',
        edition: 'Listed Offer',
        priceEtb: '25000',
        slots: '5',
        leadTime: '7–14 days delivery',
        tagline: '',
        description: '',
      });
      await Promise.all([loadOverview(), onCatalogMutated()]);
    } finally {
      setServiceBusy(false);
    }
  };

  const handleSaveRow = async (productId: string) => {
    if (!authToken) return;
    const draft = draftRows[productId];
    if (!draft) return;
    setSavingRowId(productId);
    setBannerNote(null);
    try {
      const res = await fetch(`/api/admin/services/${encodeURIComponent(productId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'X-Session-Id': sessionId,
        },
        body: JSON.stringify({
          priceEtb: Number(draft.priceEtb),
          totalStock: Number(draft.totalStock),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerNote(data.message || 'Failed to update service.');
        return;
      }
      setBannerNote('Service pricing and capacity updated.');
      await Promise.all([loadOverview(), onCatalogMutated()]);
    } finally {
      setSavingRowId(null);
    }
  };

  const handleRestock = async () => {
    if (!authToken) return;
    setBannerNote(null);
    const res = await fetch('/api/admin/restock', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'X-Session-Id': sessionId,
      },
    });
    if (res.ok) {
      setBannerNote('Monthly sprint capacity reset across all services.');
      await Promise.all([loadOverview(), onCatalogMutated()]);
    }
  };

  // Filtered inbox list
  const filteredConversations = conversations.filter(({ conversation: conv }) => {
    if (statusFilter !== 'all' && conv.status !== statusFilter) return false;
    if (unreadOnly && conv.unreadByAdmin === 0) return false;
    if (productFilter && !conv.productIds.includes(productFilter)) return false;
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const matches =
        conv.customerName.toLowerCase().includes(q) ||
        conv.customerEmail.toLowerCase().includes(q) ||
        conv.subject.toLowerCase().includes(q) ||
        conv.lastMessagePreview.toLowerCase().includes(q);
      if (!matches) return false;
    }
    return true;
  });

  const totalOpenSlots = services.reduce((sum, s) => sum + s.availableStock, 0);
  const totalRevenueCents = orders.reduce((sum, o) => sum + o.totals.totalCents, 0);
  const needsFirstRunClaim =
    adminStatus !== null && !adminStatus.envConfigured && !adminStatus.adminClaimed;

  return (
    <section
      aria-label="Admin Console"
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
            Yara Admin Workspace
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Respond to customer conversations in real time, share product offers or deliverable links, and manage ETB service listings.
          </p>
        </div>

        {isAdminSignedIn && (
          <div className="flex flex-wrap items-center gap-2.5">
            <NotificationBell
              notifications={notifications}
              onSelectConversation={handleSelectConversation}
              onMarkAllRead={handleMarkNotificationsRead}
              label="Admin notifications"
            />
            <button
              type="button"
              onClick={handleRestock}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium text-[#003B8E] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Reset Capacity</span>
            </button>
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

      {!isAdminSignedIn ? (
        <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-6">
          <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#003B8E] shrink-0">
              {needsFirstRunClaim ? (
                <KeyRound className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Lock className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-[#002B6B]">
                {needsFirstRunClaim ? 'First-Run Admin Setup' : 'Admin Sign In'}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {needsFirstRunClaim
                  ? 'No admin passcode is set yet. Create your owner admin credentials below to lock admin controls to your account.'
                  : adminStatus?.envConfigured
                  ? 'Enter the server-configured admin passcode to open the inbox and management console.'
                  : 'Sign in with your claimed Yara Technologies admin credentials.'}
              </p>
            </div>
          </div>

          {authMessage && (
            <div
              role="alert"
              className="text-sm font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
            >
              {authMessage}
            </div>
          )}

          {needsFirstRunClaim ? (
            <form onSubmit={handleClaimAdmin} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="admin-claim-name" className="block text-xs font-medium text-slate-700">
                  Admin Name
                </label>
                <input
                  id="admin-claim-name"
                  type="text"
                  required
                  value={claimForm.fullName}
                  onChange={(e) => setClaimForm({ ...claimForm, fullName: e.target.value })}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {authErrors.fullName && (
                  <p className="text-xs text-red-700">{authErrors.fullName}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="admin-claim-email" className="block text-xs font-medium text-slate-700">
                  Admin Email
                </label>
                <input
                  id="admin-claim-email"
                  type="email"
                  required
                  value={claimForm.email}
                  onChange={(e) => setClaimForm({ ...claimForm, email: e.target.value })}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {authErrors.email && (
                  <p className="text-xs text-red-700">{authErrors.email}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="admin-claim-password" className="block text-xs font-medium text-slate-700">
                  Set Admin Password (minimum 8 characters)
                </label>
                <input
                  id="admin-claim-password"
                  type="password"
                  required
                  value={claimForm.password}
                  onChange={(e) => setClaimForm({ ...claimForm, password: e.target.value })}
                  placeholder="Choose a strong admin password"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {authErrors.password && (
                  <p className="text-xs text-red-700">{authErrors.password}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full min-h-[44px] px-5 py-2.5 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {authBusy ? 'Securing Admin Account...' : 'Claim Admin Access'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminLogin} noValidate className="space-y-4">
              {!adminStatus?.envConfigured && (
                <div className="space-y-1.5">
                  <label htmlFor="admin-login-email" className="block text-xs font-medium text-slate-700">
                    Admin Email
                  </label>
                  <input
                    id="admin-login-email"
                    type="email"
                    value={loginForm.email}
                    onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="admin-login-password" className="block text-xs font-medium text-slate-700">
                  {adminStatus?.envConfigured ? 'Admin Passcode' : 'Admin Password'}
                </label>
                <input
                  id="admin-login-password"
                  type="password"
                  required
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  placeholder="Enter admin password"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {authErrors.password && (
                  <p className="text-xs text-red-700">{authErrors.password}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full min-h-[44px] px-5 py-2.5 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {authBusy ? 'Verifying...' : 'Sign In to Admin Console'}
              </button>
            </form>
          )}

          <p className="flex items-center gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100">
            <ShieldCheck className="w-4 h-4 text-[#EA580C] shrink-0" aria-hidden="true" />
            <span>Admin routes and Socket.IO channels verify signed admin tokens on every call.</span>
          </p>
        </div>
      ) : (
        <div className="space-y-7">
          {bannerNote && (
            <div className="flex items-center justify-between gap-4 bg-blue-50 border border-blue-200 text-[#002B6B] text-sm px-4 py-3 rounded-xl">
              <span>{bannerNote}</span>
              <button
                type="button"
                onClick={() => setBannerNote(null)}
                className="text-xs font-semibold underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Metrics Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500">Unread Customer Messages</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#C2410C]">
                {unreadMessagesCount}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500">Active Conversations</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#002B6B]">
                {conversations.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500">Open Sprint Slots ({services.length} services)</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#003B8E]">
                {totalOpenSlots}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-500">Bookings ({orders.length})</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-950">
                {formatCurrency(totalRevenueCents)}
              </p>
            </div>
          </div>

          {/* Admin Section Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex flex-wrap items-center gap-1.5 p-1 bg-slate-200/70 rounded-xl">
              {(
                [
                  [
                    'messages',
                    `Messages (${conversations.length})${
                      unreadMessagesCount > 0 ? ` · ${unreadMessagesCount} unread` : ''
                    }`,
                  ],
                  ['services', `Services & Add Listing (${services.length})`],
                  ['orders', `Bookings (${orders.length})`],
                  ['customers', `Customers (${customers.length})`],
                  ['emails', `Email Outbox (${emailOutbox.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  data-testid={`admin-tab-${key}`}
                  onClick={() => setActiveTab(key)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === key
                      ? 'bg-[#003B8E] text-white shadow-sm'
                      : 'text-slate-600 hover:text-[#003B8E]'
                  }`}
                >
                  {key === 'messages' && <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />}
                  {key === 'emails' && <Mail className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>{label}</span>
                </button>
              ))}
            </div>
            {overviewLoading && <span className="text-xs text-slate-500">Syncing...</span>}
          </div>

          {activeTab === 'messages' && (
            <AdminMessagesInbox
              conversations={filteredConversations}
              activeThread={activeThread}
              activeConversationId={activeConversationId}
              services={services}
              quickReplies={quickReplies}
              onlineCustomerIds={onlineCustomerIds}
              connectionState={connectionState}
              typingUser={
                activeConversationId ? typingUsers[activeConversationId] ?? null : null
              }
              authToken={authToken!}
              searchQuery={searchQuery}
              statusFilter={statusFilter}
              unreadOnly={unreadOnly}
              productFilter={productFilter}
              soundEnabled={soundEnabled}
              browserAlertsEnabled={browserAlertsEnabled}
              onSearchChange={setSearchQuery}
              onStatusFilterChange={setStatusFilter}
              onUnreadOnlyChange={setUnreadOnly}
              onProductFilterChange={setProductFilter}
              onToggleSound={() => setSoundEnabled((v) => !v)}
              onEnableBrowserAlerts={handleEnableBrowserAlerts}
              onSelectConversation={handleSelectConversation}
              onSendAdminMessage={handleSendAdminMessage}
              onUpdateStatus={handleUpdateConversationStatus}
              onAddInternalNote={handleAddInternalNote}
              onAddQuickReply={handleAddQuickReply}
              onDeleteQuickReply={handleDeleteQuickReply}
              onTypingChange={emitTyping}
            />
          )}

          {activeTab === 'services' && (
            <div className="space-y-7">
              <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#f8f9fa] border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">SKU</th>
                      <th className="py-3 px-4">Service &amp; Category</th>
                      <th className="py-3 px-4">Price (ETB)</th>
                      <th className="py-3 px-4">Total Slots</th>
                      <th className="py-3 px-4 text-right">Open</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {services.map((svc) => {
                      const draft = draftRows[svc.id] ?? {
                        priceEtb: String(Math.round(svc.priceCents / 100)),
                        totalStock: String(svc.totalStock),
                      };
                      return (
                        <tr key={svc.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                            {svc.sku}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-950">{svc.name}</p>
                            <p className="text-xs text-slate-500">{svc.category}</p>
                          </td>
                          <td className="py-3 px-4">
                            <input
                              type="number"
                              aria-label={`Price in ETB for ${svc.name}`}
                              value={draft.priceEtb}
                              onChange={(e) =>
                                setDraftRows((prev) => ({
                                  ...prev,
                                  [svc.id]: { ...draft, priceEtb: e.target.value },
                                }))
                              }
                              className="w-28 min-h-[36px] px-2.5 py-1 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                            />
                          </td>
                          <td className="py-3 px-4">
                            <input
                              type="number"
                              min={0}
                              max={99}
                              aria-label={`Slots for ${svc.name}`}
                              value={draft.totalStock}
                              onChange={(e) =>
                                setDraftRows((prev) => ({
                                  ...prev,
                                  [svc.id]: { ...draft, totalStock: e.target.value },
                                }))
                              }
                              className="w-20 min-h-[36px] px-2.5 py-1 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                            />
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#003B8E]">
                            {svc.availableStock}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={savingRowId === svc.id}
                              onClick={() => handleSaveRow(svc.id)}
                              className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1 text-xs font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-md cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{savingRowId === svc.id ? 'Saving...' : 'Update'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <form
                onSubmit={handleAddService}
                noValidate
                className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5"
              >
                <div className="space-y-1 pb-2 border-b border-slate-100">
                  <h2 className="text-lg font-bold text-[#002B6B]">
                    Publish New Service or Listed Product
                  </h2>
                  <p className="text-xs text-slate-600">
                    New listings go live immediately in the storefront catalog and capacity ledger.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="admin-svc-name" className="block text-xs font-medium text-slate-700">
                      Service / Product Title
                    </label>
                    <input
                      id="admin-svc-name"
                      type="text"
                      value={newService.name}
                      onChange={(e) => setNewService({ ...newService, name: e.target.value })}
                      placeholder="Telebirr POS Extension"
                      className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                    {serviceErrors.name && (
                      <p className="text-xs text-red-700">{serviceErrors.name}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="admin-svc-cat" className="block text-xs font-medium text-slate-700">
                      Category
                    </label>
                    <select
                      id="admin-svc-cat"
                      value={newService.category}
                      onChange={(e) =>
                        setNewService({ ...newService, category: e.target.value as ProductCategory })
                      }
                      className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      {SERVICE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="admin-svc-sku" className="block text-xs font-medium text-slate-700">
                      SKU Code
                    </label>
                    <input
                      id="admin-svc-sku"
                      type="text"
                      value={newService.sku}
                      onChange={(e) =>
                        setNewService({ ...newService, sku: e.target.value.toUpperCase() })
                      }
                      placeholder="YRA-EXT-09"
                      className="w-full min-h-[40px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                    />
                    {serviceErrors.sku && (
                      <p className="text-xs text-red-700">{serviceErrors.sku}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="admin-svc-price" className="block text-xs font-medium text-slate-700">
                      Price (ETB)
                    </label>
                    <input
                      id="admin-svc-price"
                      type="number"
                      value={newService.priceEtb}
                      onChange={(e) => setNewService({ ...newService, priceEtb: e.target.value })}
                      className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                    />
                    {serviceErrors.priceEtb && (
                      <p className="text-xs text-red-700">{serviceErrors.priceEtb}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="admin-svc-slots" className="block text-xs font-medium text-slate-700">
                      Sprint Slots
                    </label>
                    <input
                      id="admin-svc-slots"
                      type="number"
                      min={1}
                      max={99}
                      value={newService.slots}
                      onChange={(e) => setNewService({ ...newService, slots: e.target.value })}
                      className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                    />
                    {serviceErrors.slots && (
                      <p className="text-xs text-red-700">{serviceErrors.slots}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="admin-svc-lead" className="block text-xs font-medium text-slate-700">
                      Turnaround / Delivery
                    </label>
                    <input
                      id="admin-svc-lead"
                      type="text"
                      value={newService.leadTime}
                      onChange={(e) => setNewService({ ...newService, leadTime: e.target.value })}
                      className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-svc-tagline" className="block text-xs font-medium text-slate-700">
                    Short Summary (Tagline)
                  </label>
                  <input
                    id="admin-svc-tagline"
                    type="text"
                    value={newService.tagline}
                    onChange={(e) => setNewService({ ...newService, tagline: e.target.value })}
                    placeholder="Concise one-line summary shown on the service card"
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                  {serviceErrors.tagline && (
                    <p className="text-xs text-red-700">{serviceErrors.tagline}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-svc-desc" className="block text-xs font-medium text-slate-700">
                    Detailed Description
                  </label>
                  <textarea
                    id="admin-svc-desc"
                    rows={3}
                    value={newService.description}
                    onChange={(e) => setNewService({ ...newService, description: e.target.value })}
                    placeholder="Full scope, tech stack, and deliverables..."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                  {serviceErrors.description && (
                    <p className="text-xs text-red-700">{serviceErrors.description}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={serviceBusy}
                  className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-4 h-4 text-orange-300" aria-hidden="true" />
                  <span>{serviceBusy ? 'Publishing...' : 'Add Service Listing'}</span>
                </button>
              </form>
            </div>
          )}

          {activeTab === 'orders' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
              {orders.length === 0 ? (
                <p className="p-8 text-sm text-slate-600 text-center">
                  No confirmed bookings recorded yet.
                </p>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#f8f9fa] border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Booking</th>
                      <th className="py-3 px-4">Client</th>
                      <th className="py-3 px-4">Booked Services</th>
                      <th className="py-3 px-4 text-right">Total (ETB)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {orders.map((order) => (
                      <tr key={order.orderId}>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">
                          #{order.orderId}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-950">{order.shipping.fullName}</p>
                          <p className="text-xs text-slate-500">{order.shipping.email}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {order.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#002B6B]">
                          {formatCurrency(order.totals.totalCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'customers' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
              {customers.length === 0 ? (
                <p className="p-8 text-sm text-slate-600 text-center">
                  No customers or guest chats have signed in yet.
                </p>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#f8f9fa] border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Email &amp; Status</th>
                      <th className="py-3 px-4">Phone</th>
                      <th className="py-3 px-4">Company</th>
                      <th className="py-3 px-4 text-right">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {customers.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 px-4 font-semibold text-slate-950">
                          {c.fullName}
                          <span className="block text-xs font-normal text-slate-500">
                            {c.isGuest ? 'Guest Chat' : 'Registered'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          <p>{c.email}</p>
                          <p className="text-xs text-slate-500">
                            {c.emailVerified ? 'Verified' : 'Unverified'}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">
                          {c.phone || '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{c.company || '—'}</td>
                        <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums">
                          {new Date(c.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'emails' && (
            <div className="space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-xs text-[#002B6B]">
                {liveMailConfigured
                  ? 'Live outbound emails are active via RESEND_API_KEY.'
                  : 'Local Email Outbox active (configure RESEND_API_KEY in Secrets for live SMTP/API delivery). Verification, magic-link, reset, and throttled offline notifications are recorded below.'}
              </div>

              {emailOutbox.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-sm text-slate-600 text-center">
                  No email notifications logged yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {emailOutbox.map((eml) => (
                    <article
                      key={eml.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-slate-500">
                          {eml.kind} · {eml.to} · {eml.deliveryStatus}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          {new Date(eml.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#002B6B]">{eml.subject}</p>
                      <p className="text-xs text-slate-700 whitespace-pre-line">{eml.text}</p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

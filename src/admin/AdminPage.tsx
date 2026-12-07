import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Blocks,
  Check,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Home,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Tag,
  Users,
} from 'lucide-react';
import { NotificationBell } from '../components/NotificationBell';
import { ReceiptViewerButton } from '../components/ReceiptViewerButton';
import { useRealtimeChat, playSoftNotificationSound } from '../hooks/useRealtimeChat';
import {
  validateAdminClaimInput,
  validateNewServiceInput,
  type PublicUser,
} from '../lib/auth';
import {
  buildCustomerSummaries,
  filterCustomerSummaries,
  type CustomerStatusFilter,
} from '../lib/customers';
import {
  formatCurrency,
  FREE_SHIPPING_THRESHOLD_CENTS,
  normalizeWooOrderStatus,
  STANDARD_SHIPPING_CENTS,
  TAX_RATE,
  WOO_COUPONS,
  WOO_ORDER_STATUS_META,
  WOO_PLATFORM_EXTENSIONS,
  WOO_SERVICE_TYPE_META,
} from '../lib/inventory';
import type {
  AttachedProductCard,
  ConversationRecord,
  ConversationStatus,
  ConversationThreadView,
  NotificationRecord,
  QuickReplyTemplate,
} from '../lib/messaging';
import type {
  OrderRecord,
  ProductCategory,
  ProductPublicView,
  WooAnalyticsSummary,
  WooOrderStatus,
} from '../lib/types';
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
  initialTab?: 'dashboard' | 'messages';
  onAuthSuccess: (user: PublicUser, token: string) => void;
  onLogout: () => void;
  onBackToServices: () => void;
  onCatalogMutated: () => Promise<void>;
  onUnreadCountChange?: (count: number) => void;
}

const SERVICE_CATEGORIES: ProductCategory[] = [
  'Web Applications',
  'Mobile Applications',
  'Ecommerce Applications',
  'SMS (Student Management Systems)',
  'HMS (Hospital Management Systems)',
  'HRMS (Human Resource Management System)',
];

const ORDER_STATUS_OPTIONS: WooOrderStatus[] = [
  'pending',
  'processing',
  'on-hold',
  'completed',
  'cancelled',
  'refunded',
];

function getOrderStatusColor(status: WooOrderStatus): string {
  switch (status) {
    case 'completed':
      return 'text-emerald-700';
    case 'processing':
      return 'text-[#003B8E]';
    case 'on-hold':
    case 'pending':
      return 'text-[#C2410C]';
    case 'cancelled':
    case 'refunded':
      return 'text-red-700';
  }
}

function computeFallbackAnalytics(
  orders: OrderRecord[],
  services: ProductPublicView[]
): WooAnalyticsSummary {
  const categoryCounts: Record<ProductCategory, number> = {
    'Web Applications': 0,
    'Mobile Applications': 0,
    'Ecommerce Applications': 0,
    'SMS (Student Management Systems)': 0,
    'HMS (Hospital Management Systems)': 0,
    'HRMS (Human Resource Management System)': 0,
  };
  let openSlots = 0;
  for (const svc of services) {
    openSlots += svc.availableStock;
    categoryCounts[svc.category] = (categoryCounts[svc.category] ?? 0) + 1;
  }

  let grossSalesCents = 0;
  let netSalesCents = 0;
  let processingOrders = 0;
  let completedOrders = 0;
  let onHoldOrders = 0;
  let cancelledOrRefundedOrders = 0;

  for (const order of orders) {
    const status = normalizeWooOrderStatus(order.status);
    grossSalesCents += order.totals.totalCents;
    if (status === 'cancelled' || status === 'refunded') {
      cancelledOrRefundedOrders += 1;
    } else {
      netSalesCents += order.totals.totalCents;
    }
    if (status === 'processing') processingOrders += 1;
    if (status === 'completed') completedOrders += 1;
    if (status === 'on-hold' || status === 'pending') onHoldOrders += 1;
  }

  const activeCount = Math.max(1, orders.length - cancelledOrRefundedOrders);
  return {
    grossSalesCents,
    netSalesCents,
    totalOrders: orders.length,
    processingOrders,
    completedOrders,
    onHoldOrders,
    cancelledOrRefundedOrders,
    averageOrderValueCents:
      orders.length - cancelledOrRefundedOrders > 0
        ? Math.round(netSalesCents / activeCount)
        : 0,
    openSlots,
    totalServices: services.length,
    categoryCounts,
  };
}

export function AdminPage({
  authUser,
  authToken,
  sessionId,
  initialTab,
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
    | 'dashboard'
    | 'orders'
    | 'services'
    | 'messages'
    | 'customers'
    | 'marketing'
    | 'extensions'
    | 'settings'
    | 'emails'
  >(() => initialTab ?? 'dashboard');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const [services, setServices] = useState<ProductPublicView[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [analytics, setAnalytics] = useState<WooAnalyticsSummary | null>(null);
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

  // Orders WooCommerce Filter & Manage State
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | WooOrderStatus>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [orderDraft, setOrderDraft] = useState<{
    status: WooOrderStatus;
    note: string;
    deliverableLabel: string;
    deliverableUrl: string;
  }>({
    status: 'processing',
    note: '',
    deliverableLabel: '',
    deliverableUrl: '',
  });
  const [orderBusy, setOrderBusy] = useState(false);

  // Customers Filter & Detail Selection State
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerStatusFilter, setCustomerStatusFilter] = useState<CustomerStatusFilter>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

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
    regularPriceEtb: '',
    slots: '5',
    leadTime: '7–14 days delivery',
    tagline: '',
    description: '',
  });
  const [serviceErrors, setServiceErrors] = useState<Record<string, string>>({});
  const [serviceBusy, setServiceBusy] = useState(false);
  const [draftRows, setDraftRows] = useState<
    Record<string, { priceEtb: string; regularPriceEtb: string; totalStock: string }>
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
      const ordList: OrderRecord[] = Array.isArray(data.orders) ? data.orders : [];
      setServices(svcs);
      setOrders(ordList);
      setAnalytics(data.analytics ?? null);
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

      const drafts: Record<
        string,
        { priceEtb: string; regularPriceEtb: string; totalStock: string }
      > = {};
      for (const s of svcs) {
        drafts[s.id] = {
          priceEtb: String(Math.round(s.priceCents / 100)),
          regularPriceEtb:
            typeof s.regularPriceCents === 'number'
              ? String(Math.round(s.regularPriceCents / 100))
              : '',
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

  const selectedOrder = useMemo(
    () => orders.find((o) => o.orderId === selectedOrderId) ?? orders[0] ?? null,
    [orders, selectedOrderId]
  );

  useEffect(() => {
    if (!selectedOrder) return;
    setOrderDraft({
      status: normalizeWooOrderStatus(selectedOrder.status),
      note: '',
      deliverableLabel: selectedOrder.items[0]?.deliverableLabel ?? '',
      deliverableUrl: selectedOrder.items[0]?.deliverableUrl ?? '',
    });
  }, [selectedOrder?.orderId]);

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

  const handleUpdateOrderAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !selectedOrder) return;
    setOrderBusy(true);
    setBannerNote(null);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(selectedOrder.orderId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'X-Session-Id': sessionId,
        },
        body: JSON.stringify({
          status: orderDraft.status,
          note: orderDraft.note.trim() || undefined,
          deliverableLabel: orderDraft.deliverableLabel.trim() || undefined,
          deliverableUrl: orderDraft.deliverableUrl.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.order) {
        setBannerNote(data.message || 'Unable to update order.');
        return;
      }
      setOrders((prev) =>
        prev.map((o) => (o.orderId === data.order.orderId ? data.order : o))
      );
      if (data.analytics) {
        setAnalytics(data.analytics);
      }
      setOrderDraft((prev) => ({ ...prev, note: '' }));
      setBannerNote(
        `Order #${data.order.orderId} updated to ${WOO_ORDER_STATUS_META[normalizeWooOrderStatus(data.order.status)].label}.`
      );
      await onCatalogMutated();
      await loadOverview();
    } finally {
      setOrderBusy(false);
    }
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
        regularPriceEtb: '',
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
          regularPriceEtb: draft.regularPriceEtb ? Number(draft.regularPriceEtb) : undefined,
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

  // Filtered inbox & orders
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

  const filteredOrders = orders.filter((order) => {
    if (orderStatusFilter === 'all') return true;
    return normalizeWooOrderStatus(order.status) === orderStatusFilter;
  });

  const summary = analytics ?? computeFallbackAnalytics(orders, services);
  const needsFirstRunClaim =
    adminStatus !== null && !adminStatus.envConfigured && !adminStatus.adminClaimed;

  const customerSummaries = useMemo(
    () => buildCustomerSummaries(customers, orders),
    [customers, orders]
  );

  const filteredCustomers = useMemo(
    () => filterCustomerSummaries(customerSummaries, customerSearch, customerStatusFilter),
    [customerSummaries, customerSearch, customerStatusFilter]
  );

  const selectedCustomer = useMemo(
    () =>
      filteredCustomers.find((c) => c.id === selectedCustomerId) ??
      customerSummaries.find((c) => c.id === selectedCustomerId) ??
      filteredCustomers[0] ??
      null,
    [filteredCustomers, customerSummaries, selectedCustomerId]
  );

  const sidebarItems: Array<{
    key: typeof activeTab;
    label: string;
    count?: number | string;
    icon: typeof BarChart3;
  }> = [
    { key: 'dashboard', label: 'Home & Analytics', icon: Home },
    { key: 'orders', label: 'Orders', count: orders.length, icon: ClipboardList },
    { key: 'services', label: 'Products & Services', count: services.length, icon: Package },
    { key: 'customers', label: 'Customers', count: customerSummaries.length, icon: Users },
    {
      key: 'marketing',
      label: 'Marketing & Coupons',
      count: Object.keys(WOO_COUPONS).length,
      icon: Tag,
    },
    {
      key: 'extensions',
      label: 'Extensions & Modules',
      count: WOO_PLATFORM_EXTENSIONS.length,
      icon: Blocks,
    },
    {
      key: 'messages',
      label: 'Messages Inbox',
      count: unreadMessagesCount > 0 ? `${unreadMessagesCount} new` : conversations.length,
      icon: MessageSquare,
    },
    { key: 'settings', label: 'Yara Settings', icon: Settings },
    { key: 'emails', label: 'Email Outbox', count: emailOutbox.length, icon: Mail },
  ];

  const setupChecklistSteps: Array<{
    id: string;
    title: string;
    detail: string;
    done: boolean;
    targetTab: typeof activeTab;
    cta: string;
  }> = [
    {
      id: 'store-profile',
      title: 'Store details & ETB currency',
      detail: 'Addis Ababa, Ethiopia · Ethiopian Birr (ETB) · 15% VAT configured.',
      done: true,
      targetTab: 'settings',
      cta: 'Review settings',
    },
    {
      id: 'catalog-products',
      title: 'Publish software, extension & retainer products',
      detail: `${services.length} engineering packages active across Bookings, Plugins, APIs & Subscriptions.`,
      done: services.length > 0,
      targetTab: 'services',
      cta: 'Manage products',
    },
    {
      id: 'woo-extensions',
      title: 'Activate Yara Bookings, Subscriptions & Gateways',
      detail: `${WOO_PLATFORM_EXTENSIONS.length} Yara modules running (10-min slot holds, Chapa/Telebirr/Card ready).`,
      done: true,
      targetTab: 'extensions',
      cta: 'View extensions',
    },
    {
      id: 'coupons-marketing',
      title: 'Configure promo coupons & customer notifications',
      detail: 'YARA10 (10% kickoff) and STARTUP5 (5% builder credit) live at checkout.',
      done: true,
      targetTab: 'marketing',
      cta: 'Open marketing',
    },
    {
      id: 'live-orders-inbox',
      title: 'Respond to inquiries & fulfill Yara orders',
      detail: `${orders.length} orders recorded · ${conversations.length} customer/guest threads.`,
      done: orders.length > 0 || conversations.length > 0,
      targetTab: conversations.length > 0 ? 'messages' : 'orders',
      cta: conversations.length > 0 ? 'Open inbox' : 'View orders',
    },
  ];
  const completedChecklistCount = setupChecklistSteps.filter((s) => s.done).length;

  return (
    <section
      aria-label="Admin Console"
      className="max-w-[1280px] mx-auto px-6 pt-8 pb-16 sm:pt-10 sm:pb-20"
    >
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          {!authUser?.isGuest && (
            <button
              type="button"
              onClick={onBackToServices}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B8E] hover:text-[#002B6B] hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>View Storefront</span>
            </button>
          )}
          <h1 className="text-3xl sm:text-4xl font-bold text-[#002B6B] tracking-tight text-balance">
            Yara Admin Console
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Manage store analytics, fulfill orders with deliverables, adjust ETB pricing and sprint capacity, and reply in customer threads.
          </p>
        </div>

        {isAdminSignedIn && (
          <div className="flex flex-wrap items-center gap-2.5">
            {overviewLoading && (
              <span className="text-xs text-slate-500 font-medium">Syncing...</span>
            )}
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

      {authUser?.role === 'customer' ? (
        <div
          data-testid="customer-admin-blocked"
          className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-5"
        >
          <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
            <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-[#002B6B]">Access Restricted</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                You are signed in with a {authUser.isGuest ? 'guest' : 'customer'} session ({authUser.email}). Admin controls and setup tools are not available to {authUser.isGuest ? 'guests' : 'customers'}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onBackToServices}
              className="min-h-[42px] px-5 py-2 text-xs sm:text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer"
            >
              {authUser.isGuest ? 'Back to Guest Messaging' : 'Return to Shop'}
            </button>
          </div>
        </div>
      ) : !isAdminSignedIn ? (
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
        <div className="space-y-6">
          {bannerNote && (
            <div
              role="status"
              className="flex items-center justify-between gap-4 bg-blue-50 border border-blue-200 text-[#002B6B] text-sm px-4 py-3 rounded-xl"
            >
              <span className="inline-flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 text-[#003B8E]" aria-hidden="true" />
                {bannerNote}
              </span>
              <button
                type="button"
                onClick={() => setBannerNote(null)}
                className="text-xs font-semibold underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Classic WP-Admin / WooCommerce 2-Column Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
            {/* Left WP-Admin Rail */}
            <aside aria-label="Yara Admin navigation" className="lg:col-span-3 space-y-4">
              <div className="bg-[#002B6B] text-white rounded-2xl p-4 space-y-3">
                <div className="px-2 pb-3 border-b border-white/15">
                  <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                    Store Manager
                  </p>
                  <p className="text-sm font-bold truncate">{authUser?.fullName}</p>
                  <p className="text-xs text-blue-100/80 truncate">{authUser?.email}</p>
                </div>

                <nav className="space-y-1">
                  {sidebarItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-testid={`admin-tab-${item.key}`}
                        onClick={() => setActiveTab(item.key)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-xl transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-[#002B6B]'
                            : 'text-blue-100 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.count !== undefined && (
                          <span
                            className={`font-mono tabular-nums text-xs font-semibold shrink-0 ${
                              active
                                ? 'text-[#C2410C]'
                                : item.key === 'messages' && unreadMessagesCount > 0
                                ? 'text-orange-300'
                                : 'text-blue-200'
                            }`}
                          >
                            {item.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>
            </aside>

            {/* Main WooCommerce Admin Panel */}
            <div className="lg:col-span-9 min-w-0 space-y-6">
              {activeTab === 'dashboard' && (
                <div data-testid="admin-dashboard-view" className="space-y-6">
                  {/* WooCommerce Home Onboarding & Get Started Checklist */}
                  <div
                    data-testid="woo-admin-setup-checklist"
                    className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-[#C2410C]">
                          Yara Store Setup
                        </p>
                        <h2 className="text-lg font-bold text-[#002B6B]">
                          Get started with Yara Storefront
                        </h2>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-semibold text-[#003B8E] bg-blue-50 border border-blue-200 px-3 py-1 rounded-lg">
                        {completedChecklistCount} of {setupChecklistSteps.length} tasks completed
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {setupChecklistSteps.map((step, idx) => (
                        <div
                          key={step.id}
                          className="py-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span
                              className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                step.done
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {step.done ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900">{step.title}</p>
                              <p className="text-xs text-slate-600">{step.detail}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab(step.targetTab)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#003B8E] hover:underline whitespace-nowrap cursor-pointer"
                          >
                            <span>{step.cta}</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* WooCommerce Overview KPI Grid */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                      <p className="text-xs text-slate-500">Net Sales (ETB)</p>
                      <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#002B6B]">
                        {formatCurrency(summary.netSalesCents)}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Gross {formatCurrency(summary.grossSalesCents)}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                      <p className="text-xs text-slate-500">Orders Breakdown</p>
                      <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-slate-950">
                        {summary.totalOrders}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {summary.processingOrders} processing · {summary.completedOrders} completed
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                      <p className="text-xs text-slate-500">Open Sprint Slots</p>
                      <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#003B8E]">
                        {summary.openSlots}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Across {summary.totalServices} services
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                      <p className="text-xs text-slate-500">Unread Customer Messages</p>
                      <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#C2410C]">
                        {unreadMessagesCount}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {conversations.length} active threads
                      </p>
                    </div>
                  </div>

                  {/* Store Order Pipeline + Category Split */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                        <h2 className="text-base font-bold text-[#002B6B]">
                          Recent Yara Orders
                        </h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('orders')}
                          className="text-xs font-semibold text-[#003B8E] hover:underline cursor-pointer"
                        >
                          Manage all →
                        </button>
                      </div>
                      {orders.length === 0 ? (
                        <p className="text-sm text-slate-600">No orders placed yet.</p>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {orders.slice(0, 5).map((ord) => {
                            const status = normalizeWooOrderStatus(ord.status);
                            const meta = WOO_ORDER_STATUS_META[status];
                            return (
                              <div
                                key={ord.orderId}
                                className="py-3 flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-950 truncate">
                                    #{ord.orderId} · {ord.shipping.fullName}
                                  </p>
                                  <p className={`text-xs font-medium ${getOrderStatusColor(status)}`}>
                                    {meta.label}
                                  </p>
                                </div>
                                <span className="font-mono tabular-nums font-semibold text-[#002B6B] shrink-0">
                                  {formatCurrency(ord.totals.totalCents)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                        <h2 className="text-base font-bold text-[#002B6B]">
                          Catalog by Engineering Discipline
                        </h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('services')}
                          className="text-xs font-semibold text-[#003B8E] hover:underline cursor-pointer"
                        >
                          Edit products →
                        </button>
                      </div>
                      <dl className="space-y-2.5 text-xs">
                        {SERVICE_CATEGORIES.map((cat) => (
                          <div key={cat} className="flex items-center justify-between gap-3">
                            <dt className="text-slate-700 truncate">{cat}</dt>
                            <dd className="font-mono tabular-nums font-semibold text-[#002B6B] shrink-0">
                              {summary.categoryCounts[cat] ?? 0} services
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'orders' && (
                <div data-testid="admin-orders-view" className="space-y-5">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-[#002B6B]">Orders Management</h2>
                      <p className="text-xs text-slate-600">
                        Filter orders by status, post customer notes, or attach downloadable deliverables.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['all', ...ORDER_STATUS_OPTIONS] as const).map((statusKey) => {
                        const active = orderStatusFilter === statusKey;
                        const label =
                          statusKey === 'all'
                            ? `All (${orders.length})`
                            : WOO_ORDER_STATUS_META[statusKey].label;
                        return (
                          <button
                            key={statusKey}
                            type="button"
                            onClick={() => setOrderStatusFilter(statusKey)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#003B8E] text-white border-[#003B8E]'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-[#003B8E]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {filteredOrders.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-600">
                      No orders match this status filter.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                      {/* Orders Table */}
                      <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-[#f8f9fa] border-b border-slate-200 text-xs font-medium text-slate-500">
                              <th className="py-3 px-4">Order</th>
                              <th className="py-3 px-4">Date</th>
                              <th className="py-3 px-4">Status</th>
                              <th className="py-3 px-4 text-right">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-sm">
                            {filteredOrders.map((order) => {
                              const status = normalizeWooOrderStatus(order.status);
                              const meta = WOO_ORDER_STATUS_META[status];
                              const selected = selectedOrder?.orderId === order.orderId;
                              return (
                                <tr
                                  key={order.orderId}
                                  data-testid={`admin-order-row-${order.orderId}`}
                                  onClick={() => setSelectedOrderId(order.orderId)}
                                  className={`cursor-pointer transition-colors ${
                                    selected ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'
                                  }`}
                                >
                                  <td className="py-3 px-4">
                                    <p className="font-mono text-xs font-semibold text-[#003B8E]">
                                      #{order.orderId}
                                    </p>
                                    <p className="text-xs font-medium text-slate-900">
                                      {order.shipping.fullName}
                                    </p>
                                    <p className="text-xs text-slate-500">
                                      {order.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                                    </p>
                                  </td>
                                  <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                                    {new Date(order.createdAt).toLocaleDateString()}
                                  </td>
                                  <td className="py-3 px-4">
                                    <span className={`text-xs font-semibold ${getOrderStatusColor(status)}`}>
                                      {meta.label}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#002B6B] whitespace-nowrap">
                                    {formatCurrency(order.totals.totalCents)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Order Actions Panel */}
                      {selectedOrder && (
                        <form
                          onSubmit={handleUpdateOrderAdmin}
                          className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                        >
                          <div className="pb-3 border-b border-slate-100 flex items-baseline justify-between gap-2">
                            <div>
                              <h3 className="text-base font-bold text-[#002B6B]">
                                Edit Order #{selectedOrder.orderId}
                              </h3>
                              <p className="text-xs text-slate-500">
                                {selectedOrder.shipping.fullName} · {selectedOrder.shipping.email}
                              </p>
                            </div>
                            <span className="font-mono text-xs font-semibold text-slate-600">
                              {formatCurrency(selectedOrder.totals.totalCents)}
                            </span>
                          </div>

                          <div className="rounded-xl border border-slate-200 bg-[#f8f9fa] p-3.5 space-y-2 text-xs">
                            <p className="font-semibold text-slate-800">
                              Payment:{' '}
                              <span className="font-normal text-slate-700">
                                {selectedOrder.payment?.method === 'bank_transfer'
                                  ? selectedOrder.paymentMethodTitle ||
                                    `Bank Transfer — ${selectedOrder.payment.bankChannel ?? selectedOrder.payment.brand}`
                                  : `${selectedOrder.payment?.brand ?? 'Card'} •••• ${selectedOrder.payment?.last4 ?? '0000'}`}
                              </span>
                            </p>
                            {selectedOrder.payment?.transferReference && (
                              <p className="text-slate-600">
                                Reference:{' '}
                                <span className="font-mono font-semibold text-slate-900">
                                  {selectedOrder.payment.transferReference}
                                </span>
                              </p>
                            )}
                            {selectedOrder.payment?.receipt && (
                              <div className="pt-1">
                                <ReceiptViewerButton
                                  receipt={selectedOrder.payment.receipt}
                                  authToken={authToken}
                                  compact
                                />
                              </div>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="admin-order-status"
                              className="block text-xs font-medium text-slate-700"
                            >
                              Order Status
                            </label>
                            <select
                              id="admin-order-status"
                              value={orderDraft.status}
                              onChange={(e) =>
                                setOrderDraft({
                                  ...orderDraft,
                                  status: e.target.value as WooOrderStatus,
                                })
                              }
                              className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                            >
                              {ORDER_STATUS_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {WOO_ORDER_STATUS_META[opt].label} —{' '}
                                  {WOO_ORDER_STATUS_META[opt].description}
                                </option>
                              ))}
                            </select>
                            <p className="text-xs text-slate-500">
                              Setting to Cancelled or Refunded automatically returns sprint slots to open catalog capacity.
                            </p>
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="admin-order-deliv-label"
                              className="block text-xs font-medium text-slate-700"
                            >
                              Deliverable Label (Customer Downloads tab)
                            </label>
                            <input
                              id="admin-order-deliv-label"
                              type="text"
                              value={orderDraft.deliverableLabel}
                              onChange={(e) =>
                                setOrderDraft({ ...orderDraft, deliverableLabel: e.target.value })
                              }
                              placeholder="Source Code Repository & Setup Guide"
                              className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="admin-order-deliv-url"
                              className="block text-xs font-medium text-slate-700"
                            >
                              Deliverable Download URL
                            </label>
                            <input
                              id="admin-order-deliv-url"
                              type="url"
                              value={orderDraft.deliverableUrl}
                              onChange={(e) =>
                                setOrderDraft({ ...orderDraft, deliverableUrl: e.target.value })
                              }
                              placeholder="https://releases.yaratech.et/packages/project.zip"
                              className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="admin-order-note"
                              className="block text-xs font-medium text-slate-700"
                            >
                              Customer Order Note (optional)
                            </label>
                            <textarea
                              id="admin-order-note"
                              rows={2}
                              value={orderDraft.note}
                              onChange={(e) =>
                                setOrderDraft({ ...orderDraft, note: e.target.value })
                              }
                              placeholder="Sprint kickoff scheduled or deliverable bundle attached..."
                              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                            />
                          </div>

                          <button
                            type="submit"
                            disabled={orderBusy}
                            data-testid="admin-save-order-btn"
                            className="w-full min-h-[42px] px-4 py-2 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                          >
                            {orderBusy ? 'Updating Order...' : 'Save Order Update'}
                          </button>

                          {selectedOrder.orderNotes && selectedOrder.orderNotes.length > 0 && (
                            <div className="pt-3 border-t border-slate-100 space-y-2">
                              <p className="text-xs font-semibold text-slate-700">Order Notes History</p>
                              <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                                {selectedOrder.orderNotes.map((n) => (
                                  <li
                                    key={n.id}
                                    className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                                  >
                                    <p className="text-slate-800">{n.note}</p>
                                    <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                                      {n.author} · {new Date(n.createdAt).toLocaleString()}
                                    </p>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {selectedOrder.items[0]?.deliverableUrl && (
                            <p className="text-xs text-[#003B8E] inline-flex items-center gap-1">
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                Deliverable active:{' '}
                                {selectedOrder.items[0].deliverableLabel ||
                                  selectedOrder.items[0].deliverableUrl}
                              </span>
                            </p>
                          )}
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}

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
                <div data-testid="admin-services-view" className="space-y-7">
                  <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#f8f9fa] border-b border-slate-200 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4">SKU</th>
                          <th className="py-3 px-4">Product &amp; Category</th>
                          <th className="py-3 px-4">Sale Price (ETB)</th>
                          <th className="py-3 px-4">Regular (ETB)</th>
                          <th className="py-3 px-4">Slots</th>
                          <th className="py-3 px-4 text-right">Open</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {services.map((svc) => {
                          const draft = draftRows[svc.id] ?? {
                            priceEtb: String(Math.round(svc.priceCents / 100)),
                            regularPriceEtb:
                              typeof svc.regularPriceCents === 'number'
                                ? String(Math.round(svc.regularPriceCents / 100))
                                : '',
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
                                  className="w-24 min-h-[36px] px-2.5 py-1 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                                />
                              </td>
                              <td className="py-3 px-4">
                                <input
                                  type="number"
                                  aria-label={`Regular price in ETB for ${svc.name}`}
                                  value={draft.regularPriceEtb}
                                  placeholder="Optional"
                                  onChange={(e) =>
                                    setDraftRows((prev) => ({
                                      ...prev,
                                      [svc.id]: { ...draft, regularPriceEtb: e.target.value },
                                    }))
                                  }
                                  className="w-24 min-h-[36px] px-2.5 py-1 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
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
                        Add New Product / Engineering Package
                      </h2>
                      <p className="text-xs text-slate-600">
                        New products appear immediately in the Yara Shop Archive and Store API.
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
                      <span>{serviceBusy ? 'Publishing...' : 'Add Product Listing'}</span>
                    </button>
                  </form>
                </div>
              )}

              {activeTab === 'customers' && (
                <div data-testid="admin-customers-view" className="space-y-5">
                  {/* Search & Status Filter Bar */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-1 flex-wrap items-center gap-3">
                      <input
                        type="search"
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        placeholder="Search by customer name, email, phone, or company..."
                        aria-label="Search customers"
                        data-testid="admin-customer-search"
                        className="flex-1 min-w-[220px] min-h-[40px] px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                      />
                      <select
                        value={customerStatusFilter}
                        onChange={(e) =>
                          setCustomerStatusFilter(e.target.value as CustomerStatusFilter)
                        }
                        aria-label="Filter customers by status"
                        data-testid="admin-customer-status-filter"
                        className="min-h-[40px] px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                      >
                        <option value="all">All statuses ({customerSummaries.length})</option>
                        <option value="with-orders">
                          With orders ({customerSummaries.filter((c) => c.orderCount > 0).length})
                        </option>
                        <option value="verified">
                          Verified ({customerSummaries.filter((c) => c.accountStatus === 'Verified').length})
                        </option>
                        <option value="unverified">
                          Unverified ({customerSummaries.filter((c) => c.accountStatus === 'Unverified').length})
                        </option>
                        <option value="guest">
                          Guest ({customerSummaries.filter((c) => c.accountStatus === 'Guest').length})
                        </option>
                      </select>
                    </div>
                    <p className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      Showing {filteredCustomers.length} of {customerSummaries.length}
                    </p>
                  </div>

                  {customerSummaries.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-8 text-sm text-slate-600 text-center">
                      No customers or guest chats have signed in yet.
                    </div>
                  ) : filteredCustomers.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-8 text-sm text-slate-600 text-center">
                      No customers match the current search or status filter.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                      <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-[#f8f9fa] border-b border-slate-200 text-xs font-medium text-slate-500">
                              <th className="py-3 px-4">Name</th>
                              <th className="py-3 px-4">Email</th>
                              <th className="py-3 px-4 text-center">Orders</th>
                              <th className="py-3 px-4">Status</th>
                              <th className="py-3 px-4 text-right">Joined</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-sm">
                            {filteredCustomers.map((c) => {
                              const isSelected = selectedCustomer?.id === c.id;
                              const latestMeta = c.latestOrderStatus
                                ? WOO_ORDER_STATUS_META[c.latestOrderStatus]
                                : null;
                              const accountStatusColor =
                                c.accountStatus === 'Verified'
                                  ? 'text-emerald-700'
                                  : c.accountStatus === 'Unverified'
                                  ? 'text-[#C2410C]'
                                  : 'text-slate-600';
                              return (
                                <tr
                                  key={c.id}
                                  onClick={() => setSelectedCustomerId(c.id)}
                                  data-testid={`admin-customer-row-${c.id}`}
                                  className={`cursor-pointer transition-colors ${
                                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <td className="py-3 px-4 font-semibold text-slate-950">
                                    {c.fullName}
                                    {c.company && (
                                      <span className="block text-xs font-normal text-slate-500">
                                        {c.company}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-slate-700 break-all text-xs sm:text-sm">
                                    {c.email}
                                  </td>
                                  <td className="py-3 px-4 text-center font-mono tabular-nums">
                                    <span className="font-bold text-[#002B6B]">{c.orderCount}</span>
                                    {c.totalSpentCents > 0 && (
                                      <span className="block text-xs text-slate-500 whitespace-nowrap">
                                        {formatCurrency(c.totalSpentCents)}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-xs space-y-0.5">
                                    <span className={`block font-semibold ${accountStatusColor}`}>
                                      {c.accountStatus}
                                    </span>
                                    <span
                                      className={`block ${
                                        c.latestOrderStatus
                                          ? getOrderStatusColor(c.latestOrderStatus)
                                          : 'text-slate-400'
                                      }`}
                                    >
                                      {latestMeta ? `Order: ${latestMeta.label}` : 'No orders'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                                    {new Date(c.createdAt).toLocaleDateString()}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Customer Detail Panel */}
                      {selectedCustomer && (
                        <aside
                          data-testid="admin-customer-detail-panel"
                          className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                        >
                          <div className="pb-3 border-b border-slate-100 flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="text-base font-bold text-[#002B6B] truncate">
                                {selectedCustomer.fullName}
                              </h3>
                              <p className="text-xs text-slate-600 break-all">
                                {selectedCustomer.email}
                              </p>
                            </div>
                            <span
                              className={`text-xs font-semibold shrink-0 ${
                                selectedCustomer.accountStatus === 'Verified'
                                  ? 'text-emerald-700'
                                  : selectedCustomer.accountStatus === 'Unverified'
                                  ? 'text-[#C2410C]'
                                  : 'text-slate-600'
                              }`}
                            >
                              {selectedCustomer.accountStatus}
                            </span>
                          </div>

                          <dl className="grid grid-cols-2 gap-3 text-xs">
                            <div className="bg-[#f8f9fa] border border-slate-200 rounded-xl p-3 space-y-0.5">
                              <dt className="text-slate-500">Number of orders</dt>
                              <dd className="text-base font-mono font-bold text-[#002B6B] tabular-nums">
                                {selectedCustomer.orderCount}
                              </dd>
                            </div>
                            <div className="bg-[#f8f9fa] border border-slate-200 rounded-xl p-3 space-y-0.5">
                              <dt className="text-slate-500">Total spent (net)</dt>
                              <dd className="text-base font-mono font-bold text-slate-950 tabular-nums">
                                {formatCurrency(selectedCustomer.totalSpentCents)}
                              </dd>
                            </div>
                            <div className="space-y-0.5">
                              <dt className="text-slate-500">Account status</dt>
                              <dd className="font-semibold text-slate-900">
                                {selectedCustomer.isGuest
                                  ? 'Guest'
                                  : selectedCustomer.emailVerified
                                  ? 'Registered · Email Verified'
                                  : 'Registered · Unverified'}
                              </dd>
                            </div>
                            <div className="space-y-0.5">
                              <dt className="text-slate-500">Latest order status</dt>
                              <dd
                                className={`font-semibold ${
                                  selectedCustomer.latestOrderStatus
                                    ? getOrderStatusColor(selectedCustomer.latestOrderStatus)
                                    : 'text-slate-500'
                                }`}
                              >
                                {selectedCustomer.latestOrderStatus
                                  ? WOO_ORDER_STATUS_META[selectedCustomer.latestOrderStatus].label
                                  : 'No orders yet'}
                              </dd>
                            </div>
                            <div className="space-y-0.5">
                              <dt className="text-slate-500">Phone</dt>
                              <dd className="font-mono text-slate-800">
                                {selectedCustomer.phone || '—'}
                              </dd>
                            </div>
                            <div className="space-y-0.5">
                              <dt className="text-slate-500">Company</dt>
                              <dd className="text-slate-800">
                                {selectedCustomer.company || '—'}
                              </dd>
                            </div>
                            <div className="space-y-0.5 col-span-2">
                              <dt className="text-slate-500">Joined</dt>
                              <dd className="text-slate-800 tabular-nums">
                                {new Date(selectedCustomer.createdAt).toLocaleString()}
                              </dd>
                            </div>
                          </dl>

                          <div className="pt-3 border-t border-slate-100 space-y-2.5">
                            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                              Order History ({selectedCustomer.orderCount})
                            </h4>
                            {selectedCustomer.orders.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                This customer has not placed any orders yet.
                              </p>
                            ) : (
                              <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
                                {selectedCustomer.orders.map((ord) => {
                                  const st = normalizeWooOrderStatus(ord.status);
                                  const meta = WOO_ORDER_STATUS_META[st];
                                  return (
                                    <li
                                      key={ord.orderId}
                                      className="rounded-xl border border-slate-200 bg-[#f8f9fa] p-3 space-y-2 text-xs"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono font-bold text-[#002B6B]">
                                          #{ord.orderId}
                                        </span>
                                        <span className={`font-semibold ${getOrderStatusColor(st)}`}>
                                          {meta.label}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-2 text-slate-600">
                                        <span className="tabular-nums">
                                          {new Date(ord.createdAt).toLocaleDateString()} ·{' '}
                                          {ord.items.reduce((s, it) => s + it.qty, 0)} item(s)
                                        </span>
                                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                          {formatCurrency(ord.totals.totalCents)}
                                        </span>
                                      </div>
                                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                        {ord.payment?.receipt ? (
                                          <ReceiptViewerButton
                                            receipt={ord.payment.receipt}
                                            authToken={authToken}
                                            compact
                                          />
                                        ) : (
                                          <span className="text-slate-500">
                                            {ord.paymentMethodTitle ||
                                              `${ord.payment?.brand ?? 'Card'} •••• ${ord.payment?.last4 ?? '0000'}`}
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedOrderId(ord.orderId);
                                            setActiveTab('orders');
                                          }}
                                          className="text-xs font-semibold text-[#003B8E] hover:underline cursor-pointer"
                                        >
                                          Manage order →
                                        </button>
                                      </div>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        </aside>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'marketing' && (
                <div data-testid="admin-marketing-view" className="space-y-5">
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                    <div className="space-y-1 pb-3 border-b border-slate-100">
                      <h2 className="text-lg font-bold text-[#002B6B]">
                        Yara Coupons &amp; Promotions
                      </h2>
                      <p className="text-xs text-slate-600">
                        Active server-verified promo codes available to Customers on Cart and Checkout pages.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {Object.values(WOO_COUPONS).map((cpn) => {
                        const redemptions = orders.filter(
                          (o) => o.totals.couponCode === cpn.code
                        ).length;
                        return (
                          <div
                            key={cpn.code}
                            className="border border-slate-200 rounded-xl p-5 space-y-2 bg-[#f8f9fa]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-base font-bold text-[#002B6B]">
                                {cpn.code}
                              </span>
                              <span className="font-mono tabular-nums text-xs font-semibold text-[#C2410C]">
                                {cpn.discountPercent}% OFF · {redemptions} used
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">{cpn.description}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'extensions' && (
                <div data-testid="admin-extensions-view" className="space-y-5">
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                    <div className="space-y-1 pb-3 border-b border-slate-100">
                      <h2 className="text-lg font-bold text-[#002B6B]">
                        Yara Extensions &amp; Storefront Services
                      </h2>
                      <p className="text-xs text-slate-600">
                        Core and specialized Yara capabilities for Sprint Bookings, Subscriptions, Gateways, Taxes, and Messaging.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {WOO_PLATFORM_EXTENSIONS.map((ext) => (
                        <article
                          key={ext.id}
                          className="border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3 bg-white"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-[#C2410C]">{ext.category}</span>
                              <span className="font-mono text-emerald-700 font-medium">
                                {ext.planLabel}
                              </span>
                            </div>
                            <h3 className="text-sm font-bold text-[#002B6B]">{ext.name}</h3>
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {ext.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab(ext.targetTab)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#003B8E] hover:underline self-start cursor-pointer"
                          >
                            <span>Manage in Workspace</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </article>
                      ))}
                    </div>

                    <div className="pt-4 border-t border-slate-100 space-y-2">
                      <h3 className="text-sm font-bold text-[#002B6B]">
                        Active Product Service Models in Catalog
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        {(Object.keys(WOO_SERVICE_TYPE_META) as Array<keyof typeof WOO_SERVICE_TYPE_META>).map(
                          (st) => {
                            const count = services.filter((s) => s.serviceType === st).length;
                            return (
                              <div
                                key={st}
                                className="p-3 rounded-xl bg-[#f8f9fa] border border-slate-200 space-y-0.5"
                              >
                                <p className="font-semibold text-slate-900">
                                  {WOO_SERVICE_TYPE_META[st].label}
                                </p>
                                <p className="font-mono tabular-nums text-[#003B8E] font-semibold">
                                  {count} active
                                </p>
                              </div>
                            );
                          }
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'settings' && (
                <div data-testid="admin-settings-view" className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
                  <div className="space-y-1 pb-3 border-b border-slate-100">
                    <h2 className="text-lg font-bold text-[#002B6B]">
                      Yara Store Settings
                    </h2>
                    <p className="text-xs text-slate-600">
                      Authoritative Storefront defaults enforced across Cart, Checkout, and Admin reporting.
                    </p>
                  </div>

                  <dl className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
                    <div className="p-4 rounded-xl bg-[#f8f9fa] border border-slate-200 space-y-1">
                      <dt className="text-xs font-semibold text-slate-500">Store Owner &amp; Support</dt>
                      <dd className="font-semibold text-[#002B6B]">
                        Abdulaziz Alemu · Yara Technologies
                      </dd>
                      <dd className="text-xs text-slate-600">
                        abdulazizalemu0@gmail.com · +251902452700 / +251909639595
                      </dd>
                    </div>
                    <div className="p-4 rounded-xl bg-[#f8f9fa] border border-slate-200 space-y-1">
                      <dt className="text-xs font-semibold text-slate-500">Selling Location &amp; Currency</dt>
                      <dd className="font-semibold text-[#002B6B]">Ethiopia (Ethiopian Birr · ETB)</dd>
                      <dd className="text-xs text-slate-600">Prices formatted in ETB without decimal clutter</dd>
                    </div>
                    <div className="p-4 rounded-xl bg-[#f8f9fa] border border-slate-200 space-y-1">
                      <dt className="text-xs font-semibold text-slate-500">Onboarding &amp; Tax Calculation</dt>
                      <dd className="font-semibold text-[#002B6B] tabular-nums">
                        {Math.round(TAX_RATE * 100)}% VAT · Onboarding {formatCurrency(STANDARD_SHIPPING_CENTS)}
                      </dd>
                      <dd className="text-xs text-slate-600 tabular-nums">
                        Complimentary onboarding threshold: {formatCurrency(FREE_SHIPPING_THRESHOLD_CENTS)}
                      </dd>
                    </div>
                    <div className="p-4 rounded-xl bg-[#f8f9fa] border border-slate-200 space-y-1">
                      <dt className="text-xs font-semibold text-slate-500">Inventory Hold &amp; Payments</dt>
                      <dd className="font-semibold text-[#002B6B]">
                        10-Minute Slot Hold + Card Tokenization
                      </dd>
                      <dd className="text-xs text-slate-600">
                        Strict JWT + server RBAC isolation across Customer, Admin, and Guest sessions
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {activeTab === 'emails' && (
                <div className="space-y-4">
                  <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-xs text-[#002B6B]">
                    {liveMailConfigured
                      ? 'Live outbound emails are active via RESEND_API_KEY.'
                      : 'Local Email Outbox active (configure RESEND_API_KEY in Secrets for live delivery). Verification, magic-link, reset, and offline alerts are logged below.'}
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
          </div>
        </div>
      )}
    </section>
  );
}

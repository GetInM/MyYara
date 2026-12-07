import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CatalogSnapshotResponse,
  OrderRecord,
  ProductPublicView,
  ShippingDetails,
  StoreNoticeRecord,
} from '../lib/types';

function getOrCreateSessionId(): string {
  const storageKey = 'kova_atelier_session_id';
  try {
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const nextId = `kova_${randomPart.slice(0, 24)}`;
    window.sessionStorage.setItem(storageKey, nextId);
    return nextId;
  } catch {
    return `kova_${Math.random().toString(36).slice(2, 14)}`;
  }
}

export interface RecentOrderActivity {
  orderId: string;
  itemCount: number;
  totalCents: number;
  createdAt: number;
}

export interface CheckoutPayload {
  paymentMethod?: 'card' | 'bank_transfer';
  shipping: ShippingDetails;
  card?: {
    cardholderName: string;
    cardNumber: string;
    expMonth: string;
    expYear: string;
    cvc: string;
  };
  bankTransfer?: {
    bank: 'CBE' | 'Telebirr';
    reference?: string;
    receiptId: string;
  };
  idempotencyKey: string;
}

export function useStorefront(authToken?: string | null, canAccessCatalog: boolean = false) {
  const [sessionId] = useState<string>(() => getOrCreateSessionId());
  const [snapshot, setSnapshot] = useState<CatalogSnapshotResponse | null>(null);
  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);
  const [recentActivity, setRecentActivity] = useState<RecentOrderActivity[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [storeNotice, setStoreNotice] = useState<StoreNoticeRecord | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [streamConnected, setStreamConnected] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const serverClockOffsetRef = useRef<number>(0);

  const authorized = Boolean(authToken && canAccessCatalog);

  const applySnapshot = useCallback((next: CatalogSnapshotResponse) => {
    if (typeof next.serverTime === 'number') {
      serverClockOffsetRef.current = next.serverTime - Date.now();
    }
    setSnapshot(next);
    setNowMs(Date.now() + serverClockOffsetRef.current);
  }, []);

  const refreshOrders = useCallback(async () => {
    if (!authorized || !authToken) return;
    try {
      const res = await fetch('/api/orders', {
        headers: {
          'X-Session-Id': sessionId,
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      setMyOrders(Array.isArray(data.myOrders) ? data.myOrders : []);
      setRecentActivity(Array.isArray(data.recentActivity) ? data.recentActivity : []);
    } catch {
      // Non-fatal orders fetch error
    }
  }, [authToken, authorized, sessionId]);

  const fetchCatalog = useCallback(async () => {
    if (!authorized || !authToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/catalog', {
        headers: {
          'X-Session-Id': sessionId,
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (!res.ok) {
        throw new Error('Unable to load catalog inventory.');
      }
      const data: CatalogSnapshotResponse = await res.json();
      applySnapshot(data);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to reach storefront server.');
    } finally {
      setLoading(false);
    }
  }, [applySnapshot, authToken, authorized, sessionId]);

  useEffect(() => {
    if (!authorized) {
      setSnapshot(null);
      setMyOrders([]);
      setRecentActivity([]);
      setStreamConnected(false);
      setErrorMessage(null);
      setStoreNotice(null);
      setLoading(false);
      return;
    }
    void fetchCatalog();
    void refreshOrders();
  }, [authorized, fetchCatalog, refreshOrders]);

  // Authenticated SSE stream via fetch ReadableStream so credentials stay in Authorization headers
  useEffect(() => {
    if (!authorized || !authToken) return;
    let controller: AbortController | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = async () => {
      if (disposed) return;
      controller = new AbortController();
      try {
        const response = await fetch(
          `/api/inventory/stream?sessionId=${encodeURIComponent(sessionId)}`,
          {
            headers: {
              Authorization: `Bearer ${authToken}`,
              Accept: 'text/event-stream',
            },
            signal: controller.signal,
          }
        );

        if (!response.ok || !response.body) {
          throw new Error('Stream unavailable');
        }

        setStreamConnected(true);
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!disposed) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(':')) continue;
            let eventName = 'message';
            const dataLines: string[] = [];
            for (const line of frame.split('\n')) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (dataLines.length === 0) continue;
            try {
              const parsed = JSON.parse(dataLines.join('\n')) as CatalogSnapshotResponse;
              applySnapshot(parsed);
              if (eventName === 'order:confirmed') {
                void refreshOrders();
              }
            } catch {
              // Ignore malformed event payload
            }
          }
        }
      } catch {
        setStreamConnected(false);
      }

      if (!disposed) {
        setStreamConnected(false);
        reconnectTimer = window.setTimeout(() => {
          void connect();
        }, 2500);
      }
    };

    void connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      controller?.abort();
    };
  }, [applySnapshot, authToken, authorized, refreshOrders, sessionId]);

  useEffect(() => {
    const hasActiveReservations = (snapshot?.cart.items.length ?? 0) > 0;
    if (!hasActiveReservations) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now() + serverClockOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [snapshot?.cart.items.length]);

  const updateCartQty = useCallback(
    async (
      productId: string,
      qty: number
    ): Promise<{ ok: boolean; message?: string }> => {
      if (!authorized || !authToken) {
        return { ok: false, message: 'Sign in as a Customer to add services to cart.' };
      }
      setActionBusyId(productId);
      setErrorMessage(null);
      try {
        const res = await fetch('/api/store/cart/add-item', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Session-Id': sessionId,
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ productId, quantity: qty }),
        });
        const data = await res.json();
        if (data.snapshot) {
          applySnapshot(data.snapshot);
        }
        if (!res.ok) {
          const msg = data.message || 'Unable to update cart.';
          setErrorMessage(msg);
          setStoreNotice({
            id: `notice_err_${Date.now()}`,
            type: 'error',
            text: msg,
          });
          return { ok: false, message: msg };
        }
        if (qty === 0) {
          setStoreNotice({
            id: `notice_rem_${Date.now()}`,
            type: 'info',
            text: 'Service removed from your cart and slot returned to catalog.',
          });
        } else if (data.notice) {
          setStoreNotice(data.notice);
        }
        return { ok: true };
      } catch {
        const msg = 'Network error while updating cart.';
        setErrorMessage(msg);
        return { ok: false, message: msg };
      } finally {
        setActionBusyId(null);
      }
    },
    [applySnapshot, authToken, authorized, sessionId]
  );

  const applyCoupon = useCallback(
    async (code: string): Promise<{ ok: boolean; message: string }> => {
      if (!authorized || !authToken) {
        return { ok: false, message: 'Sign in as a Customer to apply coupon codes.' };
      }
      setActionBusyId('coupon');
      try {
        const res = await fetch('/api/store/cart/apply-coupon', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Session-Id': sessionId,
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ code }),
        });
        const data = await res.json();
        if (data.snapshot) {
          applySnapshot(data.snapshot);
        }
        if (!res.ok) {
          const msg = data.message || 'Invalid coupon code.';
          setStoreNotice({ id: `notice_cpn_err_${Date.now()}`, type: 'error', text: msg });
          return { ok: false, message: msg };
        }
        setStoreNotice({ id: `notice_cpn_ok_${Date.now()}`, type: 'success', text: data.message });
        return { ok: true, message: data.message };
      } catch {
        return { ok: false, message: 'Network error while validating coupon.' };
      } finally {
        setActionBusyId(null);
      }
    },
    [applySnapshot, authToken, authorized, sessionId]
  );

  const removeCoupon = useCallback(async () => {
    if (!authorized || !authToken) return;
    setActionBusyId('coupon');
    try {
      const res = await fetch('/api/store/cart/remove-coupon', {
        method: 'DELETE',
        headers: {
          'X-Session-Id': sessionId,
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json();
      if (data.snapshot) {
        applySnapshot(data.snapshot);
      }
      setStoreNotice({ id: `notice_cpn_rm_${Date.now()}`, type: 'info', text: 'Coupon removed.' });
    } finally {
      setActionBusyId(null);
    }
  }, [applySnapshot, authToken, authorized, sessionId]);

  const clearCart = useCallback(async () => {
    if (!authorized || !authToken) return;
    setActionBusyId('clear-cart');
    try {
      const res = await fetch('/api/cart', {
        method: 'DELETE',
        headers: {
          'X-Session-Id': sessionId,
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json();
      if (data.snapshot) {
        applySnapshot(data.snapshot);
      }
      setStoreNotice({
        id: `notice_clr_${Date.now()}`,
        type: 'info',
        text: 'Cart emptied and held sprint slots returned to inventory.',
      });
    } finally {
      setActionBusyId(null);
    }
  }, [applySnapshot, authToken, authorized, sessionId]);

  const submitCheckout = useCallback(
    async (
      payload: CheckoutPayload
    ): Promise<
      | { ok: true; order: OrderRecord }
      | { ok: false; message: string; fieldErrors?: Record<string, string> }
    > => {
      if (!authorized || !authToken) {
        return { ok: false, message: 'Sign in as a Customer to complete checkout.' };
      }
      setErrorMessage(null);
      try {
        const method = payload.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'card';
        let paymentToken = '';

        if (method === 'card') {
          const tokenRes = await fetch('/api/payments/tokenize', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Session-Id': sessionId,
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify(payload.card ?? {}),
          });
          const tokenData = await tokenRes.json();
          if (!tokenRes.ok || !tokenData.tokenId) {
            return {
              ok: false,
              message: tokenData.message || 'Card verification failed.',
              fieldErrors: tokenData.errors || {},
            };
          }
          paymentToken = tokenData.tokenId;
        }

        const checkoutRes = await fetch('/api/store/checkout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Session-Id': sessionId,
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            paymentMethod: method,
            paymentToken: method === 'card' ? paymentToken : undefined,
            bankTransfer: method === 'bank_transfer' ? payload.bankTransfer : undefined,
            idempotencyKey: payload.idempotencyKey,
            billing: payload.shipping,
          }),
        });
        const checkoutData = await checkoutRes.json();
        if (checkoutData.snapshot) {
          applySnapshot(checkoutData.snapshot);
        }
        if (!checkoutRes.ok || !checkoutData.order) {
          return {
            ok: false,
            message: checkoutData.message || 'Checkout could not be completed.',
            fieldErrors: checkoutData.fieldErrors || {},
          };
        }

        await refreshOrders();
        setStoreNotice({
          id: `notice_ord_${Date.now()}`,
          type: 'success',
          text:
            method === 'bank_transfer'
              ? `Order #${checkoutData.order.orderId} received with bank receipt — awaiting admin verification.`
              : `Order #${checkoutData.order.orderId} received and set to Processing.`,
          actionLabel: 'View orders',
          actionTarget: 'account',
        });
        return { ok: true, order: checkoutData.order };
      } catch {
        return {
          ok: false,
          message: 'Network error while submitting checkout. Please try again.',
        };
      }
    },
    [applySnapshot, authToken, authorized, refreshOrders, sessionId]
  );

  const restockCatalog = useCallback(async () => {
    if (!authorized || !authToken) return;
    setActionBusyId('restock');
    try {
      const res = await fetch('/api/inventory/restock', {
        method: 'POST',
        headers: {
          'X-Session-Id': sessionId,
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json();
      if (data.snapshot) {
        applySnapshot(data.snapshot);
      }
    } finally {
      setActionBusyId(null);
    }
  }, [applySnapshot, authToken, authorized, sessionId]);

  const totalBagCount = useMemo(
    () => (snapshot?.cart.items ?? []).reduce((sum, item) => sum + item.qty, 0),
    [snapshot?.cart.items]
  );

  const products: ProductPublicView[] = snapshot?.products ?? [];

  const remainingHoldSeconds = useMemo(() => {
    const earliest = snapshot?.cart.earliestExpiry;
    if (!earliest) return 0;
    return Math.max(0, Math.floor((earliest - nowMs) / 1000));
  }, [snapshot?.cart.earliestExpiry, nowMs]);

  return {
    sessionId,
    snapshot,
    products,
    cart: snapshot?.cart ?? null,
    totalBagCount,
    remainingHoldSeconds,
    myOrders,
    recentActivity,
    loading,
    errorMessage,
    clearError: () => setErrorMessage(null),
    storeNotice,
    setStoreNotice,
    clearStoreNotice: () => setStoreNotice(null),
    actionBusyId,
    streamConnected,
    updateCartQty,
    applyCoupon,
    removeCoupon,
    clearCart,
    submitCheckout,
    restockCatalog,
    refreshOrders,
    fetchCatalog,
  };
}

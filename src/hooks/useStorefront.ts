import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CatalogSnapshotResponse,
  OrderRecord,
  ProductPublicView,
  ShippingDetails,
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
  shipping: ShippingDetails;
  card: {
    cardholderName: string;
    cardNumber: string;
    expMonth: string;
    expYear: string;
    cvc: string;
  };
  idempotencyKey: string;
}

export function useStorefront(authToken?: string | null) {
  const [sessionId] = useState<string>(() => getOrCreateSessionId());
  const [snapshot, setSnapshot] = useState<CatalogSnapshotResponse | null>(null);
  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);
  const [recentActivity, setRecentActivity] = useState<RecentOrderActivity[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [streamConnected, setStreamConnected] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const serverClockOffsetRef = useRef<number>(0);

  const applySnapshot = useCallback((next: CatalogSnapshotResponse) => {
    if (typeof next.serverTime === 'number') {
      serverClockOffsetRef.current = next.serverTime - Date.now();
    }
    setSnapshot(next);
    setNowMs(Date.now() + serverClockOffsetRef.current);
  }, []);

  const refreshOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/orders', {
        headers: { 'X-Session-Id': sessionId },
      });
      if (!res.ok) return;
      const data = await res.json();
      setMyOrders(Array.isArray(data.myOrders) ? data.myOrders : []);
      setRecentActivity(Array.isArray(data.recentActivity) ? data.recentActivity : []);
    } catch {
      // Non-fatal orders fetch error
    }
  }, [sessionId]);

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/catalog', {
        headers: { 'X-Session-Id': sessionId },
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
  }, [applySnapshot, sessionId]);

  useEffect(() => {
    fetchCatalog();
    refreshOrders();
  }, [fetchCatalog, refreshOrders]);

  useEffect(() => {
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      source = new EventSource(`/api/inventory/stream?sessionId=${encodeURIComponent(sessionId)}`);

      const handleEvent = (event: MessageEvent) => {
        try {
          const parsed = JSON.parse(event.data) as CatalogSnapshotResponse;
          applySnapshot(parsed);
        } catch {
          // Ignore malformed event frame
        }
      };

      source.addEventListener('inventory:snapshot', handleEvent);
      source.addEventListener('inventory:updated', handleEvent);
      source.addEventListener('inventory:restocked', handleEvent);
      source.addEventListener('reservation:expired', handleEvent);
      source.addEventListener('order:confirmed', (event) => {
        handleEvent(event);
        refreshOrders();
      });

      source.onopen = () => {
        setStreamConnected(true);
      };

      source.onerror = () => {
        setStreamConnected(false);
        source?.close();
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      source?.close();
    };
  }, [applySnapshot, refreshOrders, sessionId]);

  // 1-second local clock tick strictly for rendering reservation countdown timers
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
      setActionBusyId(productId);
      setErrorMessage(null);
      try {
        const res = await fetch(`/api/cart/items/${encodeURIComponent(productId)}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-Session-Id': sessionId,
          },
          body: JSON.stringify({ qty }),
        });
        const data = await res.json();
        if (data.snapshot) {
          applySnapshot(data.snapshot);
        }
        if (!res.ok) {
          const msg = data.message || 'Unable to update reservation.';
          setErrorMessage(msg);
          return { ok: false, message: msg };
        }
        return { ok: true };
      } catch {
        const msg = 'Network error while reserving stock.';
        setErrorMessage(msg);
        return { ok: false, message: msg };
      } finally {
        setActionBusyId(null);
      }
    },
    [applySnapshot, sessionId]
  );

  const clearCart = useCallback(async () => {
    setActionBusyId('clear-cart');
    try {
      const res = await fetch('/api/cart', {
        method: 'DELETE',
        headers: { 'X-Session-Id': sessionId },
      });
      const data = await res.json();
      if (data.snapshot) {
        applySnapshot(data.snapshot);
      }
    } finally {
      setActionBusyId(null);
    }
  }, [applySnapshot, sessionId]);

  const submitCheckout = useCallback(
    async (
      payload: CheckoutPayload
    ): Promise<
      | { ok: true; order: OrderRecord }
      | { ok: false; message: string; fieldErrors?: Record<string, string> }
    > => {
      setErrorMessage(null);
      try {
        const tokenRes = await fetch('/api/payments/tokenize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Session-Id': sessionId,
          },
          body: JSON.stringify(payload.card),
        });
        const tokenData = await tokenRes.json();
        if (!tokenRes.ok || !tokenData.tokenId) {
          return {
            ok: false,
            message: tokenData.message || 'Card verification failed.',
            fieldErrors: tokenData.errors || {},
          };
        }

        const checkoutHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Session-Id': sessionId,
        };
        if (authToken) {
          checkoutHeaders.Authorization = `Bearer ${authToken}`;
        }

        const checkoutRes = await fetch('/api/checkout', {
          method: 'POST',
          headers: checkoutHeaders,
          body: JSON.stringify({
            paymentToken: tokenData.tokenId,
            idempotencyKey: payload.idempotencyKey,
            shipping: payload.shipping,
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
        return { ok: true, order: checkoutData.order };
      } catch {
        return {
          ok: false,
          message: 'Network error while processing payment. Your card was not charged.',
        };
      }
    },
    [applySnapshot, authToken, refreshOrders, sessionId]
  );

  const restockCatalog = useCallback(async () => {
    setActionBusyId('restock');
    try {
      const headers: Record<string, string> = { 'X-Session-Id': sessionId };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/inventory/restock', {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (data.snapshot) {
        applySnapshot(data.snapshot);
      }
    } finally {
      setActionBusyId(null);
    }
  }, [applySnapshot, authToken, sessionId]);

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
    actionBusyId,
    streamConnected,
    updateCartQty,
    clearCart,
    submitCheckout,
    restockCatalog,
    refreshOrders,
    fetchCatalog,
  };
}

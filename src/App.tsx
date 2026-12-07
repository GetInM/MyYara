import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Lock, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { AdminPage } from './admin/AdminPage';
import { CartDrawer } from './components/CartDrawer';
import { CartPageView } from './components/CartPageView';
import { CheckoutPageView } from './components/CheckoutPageView';
import { CustomerSupportView } from './components/CustomerSupportView';
import { EntryAccessGate } from './components/EntryAccessGate';
import { Header, type AppPage } from './components/Header';
import { LandingWelcomeView } from './components/LandingWelcomeView';
import { LedgerModal } from './components/LedgerModal';
import { ShopArchiveView } from './components/ShopArchiveView';
import { SingleProductView } from './components/SingleProductView';
import { StoreNoticeBanner } from './components/StoreNoticeBanner';
import { AccountPage } from './customer/AccountPage';
import { useStorefront } from './hooks/useStorefront';
import type { PublicUser } from './lib/auth';
import type { OrderRecord, ProductPublicView } from './lib/types';

type AccountSection = 'dashboard' | 'orders' | 'downloads' | 'conversations' | 'details';

const pendingVerifyRedemptions = new Map<
  string,
  Promise<{ ok: boolean; data: { user?: PublicUser; token?: string; message?: string } }>
>();
const pendingMagicRedemptions = new Map<
  string,
  Promise<{ ok: boolean; data: { user?: PublicUser; token?: string; message?: string } }>
>();

function redeemVerifyTokenOnce(token: string) {
  const existing = pendingVerifyRedemptions.get(token);
  if (existing) return existing;
  const promise = fetch('/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
    .then(async (r) => ({ ok: r.ok, data: await r.json().catch(() => ({})) }))
    .catch(() => ({ ok: false, data: { message: 'Network error while verifying email.' } }));
  pendingVerifyRedemptions.set(token, promise);
  return promise;
}

function redeemMagicTokenOnce(token: string) {
  const existing = pendingMagicRedemptions.get(token);
  if (existing) return existing;
  const promise = fetch('/api/auth/magic-link/redeem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
    .then(async (r) => ({ ok: r.ok, data: await r.json().catch(() => ({})) }))
    .catch(() => ({ ok: false, data: { message: 'Network error while redeeming magic link.' } }));
  pendingMagicRedemptions.set(token, promise);
  return promise;
}

function parseLocationRoute(): { page: AppPage; productSlug: string | null } {
  if (typeof window === 'undefined') {
    return { page: 'store', productSlug: null };
  }
  const pathname = window.location.pathname;
  const hash = window.location.hash;
  const params = new URLSearchParams(window.location.search);

  if (pathname === '/admin' || hash === '#admin') {
    return { page: 'admin', productSlug: null };
  }
  if (pathname === '/support' || hash === '#support') {
    return { page: 'support', productSlug: null };
  }
  if (pathname === '/cart' || hash === '#cart') {
    return { page: 'cart', productSlug: null };
  }
  if (pathname === '/checkout' || hash === '#checkout') {
    return { page: 'checkout', productSlug: null };
  }
  if (pathname === '/order-received' || hash === '#order-received') {
    return { page: 'order-received', productSlug: null };
  }
  if (pathname.startsWith('/product/')) {
    const slug = decodeURIComponent(pathname.slice('/product/'.length)).replace(/\/+$/, '');
    if (slug) {
      return { page: 'product', productSlug: slug };
    }
  }
  if (
    pathname === '/account' ||
    pathname === '/customer' ||
    pathname === '/contact' ||
    hash === '#account' ||
    hash === '#customer' ||
    hash === '#contact' ||
    params.has('verify') ||
    params.has('magic') ||
    params.has('reset') ||
    params.has('conversation') ||
    params.has('product') ||
    params.get('contact') === 'general'
  ) {
    return { page: 'account', productSlug: null };
  }
  return { page: 'store', productSlug: null };
}

export default function App() {
  const [authUser, setAuthUser] = useState<PublicUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);

  const isUnverifiedCustomer = Boolean(
    authUser && authUser.role === 'customer' && !authUser.isGuest && !authUser.emailVerified
  );
  const isAuthenticated = Boolean(authUser && authToken && !isUnverifiedCustomer);
  const isGuest = authUser?.role === 'customer' && Boolean(authUser.isGuest);
  const canAccessStorefront = Boolean(
    authUser &&
      authToken &&
      !isGuest &&
      (authUser.role === 'admin' || authUser.emailVerified)
  );

  const {
    sessionId,
    products,
    cart,
    totalBagCount,
    remainingHoldSeconds,
    myOrders,
    recentActivity,
    loading,
    errorMessage,
    clearError,
    storeNotice,
    setStoreNotice,
    clearStoreNotice,
    actionBusyId,
    streamConnected,
    updateCartQty,
    applyCoupon,
    removeCoupon,
    clearCart,
    submitCheckout,
    restockCatalog,
    fetchCatalog,
  } = useStorefront(authToken, canAccessStorefront);

  const initialRoute = useMemo(() => parseLocationRoute(), []);
  const [activePage, setActivePage] = useState<AppPage>(() => initialRoute.page);
  const [activeProductSlug, setActiveProductSlug] = useState<string | null>(
    () => initialRoute.productSlug
  );
  const [receivedOrder, setReceivedOrder] = useState<OrderRecord | null>(null);
  const [accountSection, setAccountSection] = useState<AccountSection>('dashboard');
  const [adminTab, setAdminTab] = useState<'dashboard' | 'messages'>(() => {
    if (typeof window === 'undefined') return 'dashboard';
    return new URLSearchParams(window.location.search).get('tab') === 'messages'
      ? 'messages'
      : 'dashboard';
  });

  // Messaging routing intent state
  const [pendingProductId, setPendingProductId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('product');
  });
  const [pendingGeneralContact, setPendingGeneralContact] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.pathname === '/contact' ||
      window.location.hash === '#contact' ||
      new URLSearchParams(window.location.search).get('contact') === 'general'
    );
  });
  const [pendingInitialText, setPendingInitialText] = useState<string | null>(null);
  const [initialConversationId, setInitialConversationId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('conversation');
  });
  const [resetTokenFromUrl, setResetTokenFromUrl] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('reset');
  });

  const [liveMailConfigured, setLiveMailConfigured] = useState(false);
  const [customerUnreadCount, setCustomerUnreadCount] = useState(0);
  const [adminUnreadCount, setAdminUnreadCount] = useState(0);
  const [authBanner, setAuthBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );

  const [bagOpen, setBagOpen] = useState(false);
  const [ledgerState, setLedgerState] = useState<{ open: boolean; tab: 'inventory' | 'orders' }>({
    open: false,
    tab: 'inventory',
  });
  const [gateState, setGateState] = useState<{
    open: boolean;
    role: 'customer' | 'admin' | 'guest';
  }>(() => {
    const isAdminDirect = initialRoute.page === 'admin';
    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const isContactDirect = Boolean(
      params?.get('contact') === 'general' ||
        (typeof window !== 'undefined' &&
          (window.location.pathname === '/contact' || window.location.hash === '#contact'))
    );
    const hasProtectedRoute = Boolean(
      (initialRoute.page !== 'store' && initialRoute.page !== 'support') ||
        params?.has('reset') ||
        params?.has('verify') ||
        params?.has('magic') ||
        params?.has('product')
    );
    return {
      open: isAdminDirect || isContactDirect || hasProtectedRoute,
      role: isAdminDirect ? 'admin' : isContactDirect ? 'guest' : 'customer',
    };
  });

  useEffect(() => {
    const syncFromLocation = () => {
      const parsed = parseLocationRoute();
      setActivePage(parsed.page);
      setActiveProductSlug(parsed.productSlug);
      if (parsed.page === 'admin') {
        const nextTab =
          new URLSearchParams(window.location.search).get('tab') === 'messages'
            ? 'messages'
            : 'dashboard';
        setAdminTab(nextTab);
      }
      if (!authToken && parsed.page !== 'store' && parsed.page !== 'support') {
        setGateState({
          open: true,
          role: parsed.page === 'admin' ? 'admin' : 'customer',
        });
      }
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, [authToken]);

  // Load server presence config and process magic-link or verification tokens from URL
  useEffect(() => {
    let active = true;
    void fetch('/api/presence/admin')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) {
          setLiveMailConfigured(Boolean(data.liveMailConfigured));
        }
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verify');
    const magicToken = params.get('magic');

    if (verifyToken) {
      void redeemVerifyTokenOnce(verifyToken).then(({ ok, data }) => {
        if (!active) return;
        if (ok && data.user) {
          setAuthUser(data.user);
          if (data.token) {
            setAuthToken(data.token);
          }
          setGateState({ open: false, role: 'customer' });
          setAuthBanner({
            tone: 'success',
            text: `Email verified for ${data.user.email}. You now have full access to Yara.`,
          });
          window.history.replaceState(null, '', '/');
          setActivePage('store');
          setAccountSection('dashboard');
        } else {
          setAuthBanner({
            tone: 'error',
            text: data?.message || 'Email verification link expired or invalid.',
          });
          window.history.replaceState(null, '', '/');
          setActivePage('store');
          setGateState({ open: true, role: 'customer' });
        }
      });
    } else if (magicToken) {
      void redeemMagicTokenOnce(magicToken).then(({ ok, data }) => {
        if (!active) return;
        if (ok && data.user && data.token) {
          setAuthUser(data.user);
          setAuthToken(data.token);
          setGateState({ open: false, role: 'customer' });
          setAuthBanner({
            tone: 'success',
            text: `Signed in via magic link as ${data.user.fullName}.`,
          });
        } else {
          setAuthBanner({
            tone: 'error',
            text: data?.message || 'Magic link expired or already redeemed.',
          });
        }
        window.history.replaceState(null, '', '/account');
        setActivePage('account');
        setAccountSection('dashboard');
      });
    }

    return () => {
      active = false;
    };
  }, []);

  const handleNavigate = useCallback(
    (page: AppPage, anchorOrSlug?: string) => {
      // Guest isolation: never allow navigating into shop/product/cart/checkout
      if (
        isGuest &&
        (page === 'store' ||
          page === 'support' ||
          page === 'product' ||
          page === 'cart' ||
          page === 'checkout' ||
          page === 'order-received')
      ) {
        setActivePage('account');
        setAccountSection('conversations');
        if (window.location.pathname !== '/account') {
          window.history.pushState(null, '', '/account');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      setBagOpen(false);
      setActivePage(page);

      if (page === 'support') {
        if (window.location.pathname !== '/support') {
          window.history.pushState(null, '', '/support');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (page === 'product') {
        const slug = anchorOrSlug ?? null;
        setActiveProductSlug(slug);
        const target = slug ? `/product/${encodeURIComponent(slug)}` : '/';
        if (window.location.pathname !== target) {
          window.history.pushState(null, '', target);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (page === 'cart') {
        if (window.location.pathname !== '/cart') {
          window.history.pushState(null, '', '/cart');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (page === 'checkout') {
        if (window.location.pathname !== '/checkout') {
          window.history.pushState(null, '', '/checkout');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (page === 'order-received') {
        if (window.location.pathname !== '/order-received') {
          window.history.pushState(null, '', '/order-received');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (page === 'account') {
        if (
          anchorOrSlug === 'dashboard' ||
          anchorOrSlug === 'orders' ||
          anchorOrSlug === 'downloads' ||
          anchorOrSlug === 'conversations' ||
          anchorOrSlug === 'details'
        ) {
          setAccountSection(anchorOrSlug);
        } else if (pendingProductId || pendingGeneralContact || initialConversationId) {
          setAccountSection('conversations');
        }
        if (window.location.pathname !== '/account') {
          window.history.pushState(null, '', '/account');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (page === 'admin') {
        const nextTab = anchorOrSlug === 'messages' ? 'messages' : 'dashboard';
        setAdminTab(nextTab);
        const targetUrl = nextTab === 'messages' ? '/admin?tab=messages' : '/admin';
        if (window.location.pathname + window.location.search !== targetUrl) {
          window.history.pushState(null, '', targetUrl);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const nextUrl = anchorOrSlug && anchorOrSlug !== 'top' ? `/#${anchorOrSlug}` : '/';
      if (window.location.pathname + window.location.hash !== nextUrl) {
        window.history.pushState(null, '', nextUrl);
      }
      if (anchorOrSlug && anchorOrSlug !== 'top') {
        window.requestAnimationFrame(() => {
          const el = document.getElementById(anchorOrSlug);
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [initialConversationId, isGuest, pendingGeneralContact, pendingProductId]
  );

  const handleMessageAdmin = useCallback(
    (product: ProductPublicView) => {
      if (authUser?.role === 'admin') return;
      setPendingGeneralContact(false);
      setPendingInitialText(null);
      setPendingProductId(product.id);
      setAccountSection('conversations');
      setActivePage('account');
      window.history.pushState(null, '', `/account?product=${encodeURIComponent(product.id)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [authUser?.role]
  );

  const handleMessageAdminAboutOrder = useCallback(
    (order: OrderRecord) => {
      if (authUser?.role === 'admin') return;
      setPendingProductId(order.items[0]?.productId ?? null);
      setPendingGeneralContact(false);
      setPendingInitialText(
        `Hi Abdulaziz, I just placed Yara Order #${order.orderId} (${order.items
          .map((i) => `${i.qty}x ${i.name}`)
          .join(', ')}). Let's coordinate kickoff.`
      );
      setAccountSection('conversations');
      setActivePage('account');
      window.history.pushState(null, '', '/account');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [authUser?.role]
  );

  const handleContactUs = useCallback(() => {
    if (authUser?.role === 'admin') return;
    setPendingProductId(null);
    setPendingInitialText(null);
    setPendingGeneralContact(true);
    setAccountSection('conversations');
    setActivePage('account');
    window.history.pushState(null, '', '/account?contact=general');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [authUser?.role]);

  const handleStartSupportMessage = useCallback(
    (initialText?: string) => {
      if (authUser?.role === 'admin') return;
      if (!isAuthenticated) {
        setPendingInitialText(initialText?.trim() || null);
        setGateState({ open: true, role: 'guest' });
        return;
      }
      setPendingProductId(null);
      setPendingGeneralContact(true);
      setPendingInitialText(initialText?.trim() || null);
      setAccountSection('conversations');
      setActivePage('account');
      window.history.pushState(null, '', '/account?contact=general');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [authUser?.role, isAuthenticated]
  );

  const handleAuthSuccess = useCallback(
    (user: PublicUser, token: string, initialGuestMessage?: string) => {
      setAuthUser(user);
      setAuthToken(token);
      if (user.role === 'admin') {
        setPendingProductId(null);
        setPendingGeneralContact(false);
        setPendingInitialText(null);
        setActivePage('admin');
        if (window.location.pathname !== '/admin') {
          window.history.replaceState(null, '', '/admin');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (user.isGuest) {
        setPendingProductId(null);
        setPendingGeneralContact(true);
        setPendingInitialText(initialGuestMessage?.trim() || null);
        setAccountSection('conversations');
        setActivePage('account');
        if (window.location.pathname !== '/account') {
          window.history.replaceState(null, '', '/account');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (pendingProductId || pendingGeneralContact || initialConversationId) {
        setAccountSection('conversations');
        setActivePage('account');
        if (window.location.pathname !== '/account') {
          window.history.replaceState(null, '', '/account');
        }
      } else {
        setAccountSection('dashboard');
        setActivePage('store');
        if (window.location.pathname !== '/') {
          window.history.replaceState(null, '', '/');
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [initialConversationId, pendingGeneralContact, pendingProductId]
  );

  const handleLogout = useCallback(() => {
    setAuthUser(null);
    setAuthToken(null);
    setCustomerUnreadCount(0);
    setAdminUnreadCount(0);
    setPendingProductId(null);
    setPendingGeneralContact(false);
    setPendingInitialText(null);
    setInitialConversationId(null);
    setBagOpen(false);
    setLedgerState({ open: false, tab: 'inventory' });
    setActiveProductSlug(null);
    setReceivedOrder(null);
    setAccountSection('dashboard');
    setActivePage('store');
    setGateState({ open: false, role: 'customer' });
    if (window.location.pathname !== '/' || window.location.search || window.location.hash) {
      window.history.replaceState(null, '', '/');
    }
  }, []);

  const pendingProduct = useMemo(
    () => products.find((p) => p.id === pendingProductId) ?? null,
    [products, pendingProductId]
  );

  const activeSingleProduct = useMemo(
    () =>
      products.find(
        (p) => p.slug === activeProductSlug || p.id === activeProductSlug
      ) ?? null,
    [activeProductSlug, products]
  );

  const supportCatalogProducts = useMemo<ProductPublicView[]>(() => [], []);

  const handleAddToBag = async (product: ProductPublicView) => {
    const res = await updateCartQty(product.id, product.myReservedQty + 1);
    if (res.ok) {
      setBagOpen(true);
    }
  };

  const handleInspectProduct = (product: ProductPublicView) => {
    handleNavigate('product', product.slug || product.id);
  };

  const handleNoticeAction = (
    target: 'cart' | 'checkout' | 'shop' | 'account' | 'orders'
  ) => {
    clearStoreNotice();
    if (target === 'cart') {
      handleNavigate('cart');
    } else if (target === 'checkout') {
      handleNavigate('checkout');
    } else if (target === 'shop') {
      handleNavigate('store');
    } else if (target === 'orders') {
      setAccountSection('orders');
      handleNavigate('account', 'orders');
    } else {
      handleNavigate('account');
    }
  };

  const effectiveAccountSection: AccountSection =
    pendingProduct || pendingGeneralContact || initialConversationId
      ? 'conversations'
      : accountSection;

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[#f5f7fa] text-slate-950">
      <Header
        activePage={activePage}
        bagCount={totalBagCount}
        authUser={authUser}
        customerUnreadCount={customerUnreadCount}
        adminUnreadCount={adminUnreadCount}
        onNavigate={handleNavigate}
        onContactUs={handleContactUs}
        onOpenBag={() => setBagOpen(true)}
        onOpenLedger={(tab) => setLedgerState({ open: true, tab })}
        onOpenGate={(role = 'customer') => setGateState({ open: true, role })}
        onLogout={isAuthenticated ? handleLogout : undefined}
      />

      {authBanner && (
        <div
          role="status"
          className={`border-b text-xs px-6 py-2.5 flex items-center justify-between gap-4 ${
            authBanner.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="max-w-[1280px] mx-auto w-full flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              {authBanner.text}
            </span>
            <button
              type="button"
              onClick={() => setAuthBanner(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded hover:bg-black/5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {isGuest ? (
          activePage === 'admin' ? (
            <AdminPage
              authUser={authUser}
              authToken={authToken}
              sessionId={sessionId}
              onAuthSuccess={handleAuthSuccess}
              onLogout={handleLogout}
              onBackToServices={() => handleNavigate('account', 'conversations')}
              onCatalogMutated={fetchCatalog}
              onUnreadCountChange={setAdminUnreadCount}
            />
          ) : (
            <AccountPage
              authUser={authUser}
              authToken={authToken}
              pendingProduct={pendingProduct}
              pendingGeneralContact={pendingGeneralContact}
              pendingInitialText={pendingInitialText}
              initialConversationId={initialConversationId}
              initialSection="conversations"
              resetTokenFromUrl={resetTokenFromUrl}
              liveMailConfigured={liveMailConfigured}
              onAuthSuccess={handleAuthSuccess}
              onUserUpdated={(updated) => setAuthUser(updated)}
              onLogout={handleLogout}
              onConsumeIntent={() => {
                setPendingProductId(null);
                setPendingGeneralContact(false);
                setPendingInitialText(null);
                setInitialConversationId(null);
                if (window.location.search) {
                  window.history.replaceState(null, '', '/account');
                }
              }}
              onClearUrlTokens={() => {
                setResetTokenFromUrl(null);
                if (window.location.search) {
                  window.history.replaceState(null, '', '/account');
                }
              }}
              onBackToServices={() => handleNavigate('account', 'conversations')}
              onOpenAdminInbox={() => handleNavigate('admin')}
              onInspectProduct={(productId) => {
                handleNavigate('product', productId);
              }}
              onUnreadCountChange={setCustomerUnreadCount}
            />
          )
        ) : isAuthenticated && activePage === 'account' ? (
          <AccountPage
            authUser={authUser}
            authToken={authToken}
            pendingProduct={pendingProduct}
            pendingGeneralContact={pendingGeneralContact}
            pendingInitialText={pendingInitialText}
            initialConversationId={initialConversationId}
            initialSection={effectiveAccountSection}
            resetTokenFromUrl={resetTokenFromUrl}
            liveMailConfigured={liveMailConfigured}
            onAuthSuccess={handleAuthSuccess}
            onUserUpdated={(updated) => setAuthUser(updated)}
            onLogout={handleLogout}
            onConsumeIntent={() => {
              setPendingProductId(null);
              setPendingGeneralContact(false);
              setPendingInitialText(null);
              setInitialConversationId(null);
              if (window.location.search) {
                window.history.replaceState(null, '', '/account');
              }
            }}
            onClearUrlTokens={() => {
              setResetTokenFromUrl(null);
              if (window.location.search) {
                window.history.replaceState(null, '', '/account');
              }
            }}
            onBackToServices={() => handleNavigate('store', 'top')}
            onOpenAdminInbox={() => handleNavigate('admin')}
            onInspectProduct={(productId) => {
              handleNavigate('product', productId);
            }}
            onUnreadCountChange={setCustomerUnreadCount}
          />
        ) : isAuthenticated && activePage === 'admin' ? (
          <AdminPage
            authUser={authUser}
            authToken={authToken}
            sessionId={sessionId}
            initialTab={adminTab}
            onAuthSuccess={handleAuthSuccess}
            onLogout={handleLogout}
            onBackToServices={() => handleNavigate('store', 'top')}
            onCatalogMutated={fetchCatalog}
            onUnreadCountChange={setAdminUnreadCount}
          />
        ) : canAccessStorefront && activePage === 'product' && activeSingleProduct ? (
          <>
            {(storeNotice || errorMessage) && (
              <div className="max-w-[1280px] mx-auto px-6 pt-6 space-y-3">
                <StoreNoticeBanner
                  notice={storeNotice}
                  onAction={handleNoticeAction}
                  onDismiss={clearStoreNotice}
                />
                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-4 bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-xl"
                  >
                    <span>{errorMessage}</span>
                    <button
                      type="button"
                      onClick={clearError}
                      className="text-xs font-semibold underline cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            )}
            <SingleProductView
              product={activeSingleProduct}
              allProducts={products}
              actionBusyId={actionBusyId}
              canMessageAdmin={authUser?.role !== 'admin'}
              onBackToShop={() => handleNavigate('store', 'top')}
              onReserve={updateCartQty}
              onOpenBag={() => setBagOpen(true)}
              onInspectProduct={handleInspectProduct}
              onMessageAdmin={handleMessageAdmin}
            />
          </>
        ) : canAccessStorefront && activePage === 'cart' ? (
          <>
            {storeNotice && (
              <div className="max-w-[1280px] mx-auto px-6 pt-6">
                <StoreNoticeBanner
                  notice={storeNotice}
                  onAction={handleNoticeAction}
                  onDismiss={clearStoreNotice}
                />
              </div>
            )}
            <CartPageView
              items={cart?.items ?? []}
              totals={cart?.totals ?? null}
              remainingHoldSeconds={remainingHoldSeconds}
              actionBusyId={actionBusyId}
              onUpdateQty={updateCartQty}
              onApplyCoupon={applyCoupon}
              onRemoveCoupon={removeCoupon}
              onClearCart={clearCart}
              onProceedToCheckout={() => handleNavigate('checkout')}
              onBackToShop={() => handleNavigate('store', 'top')}
            />
          </>
        ) : canAccessStorefront &&
          (activePage === 'checkout' || activePage === 'order-received') ? (
          <>
            {storeNotice && activePage === 'checkout' && (
              <div className="max-w-[1280px] mx-auto px-6 pt-6">
                <StoreNoticeBanner
                  notice={storeNotice}
                  onAction={handleNoticeAction}
                  onDismiss={clearStoreNotice}
                />
              </div>
            )}
            <CheckoutPageView
              authUser={authUser}
              authToken={authToken}
              items={cart?.items ?? []}
              totals={cart?.totals ?? null}
              remainingHoldSeconds={remainingHoldSeconds}
              receivedOrder={
                activePage === 'order-received' ? receivedOrder ?? myOrders[0] ?? null : null
              }
              onApplyCoupon={applyCoupon}
              onSubmitCheckout={submitCheckout}
              onOrderReceived={(order) => {
                setReceivedOrder(order);
                setStoreNotice({
                  id: `notice_order_${Date.now()}`,
                  type: 'success',
                  text: `Order #${order.orderId} confirmed (${order.status}).`,
                  actionLabel: 'View in My Account',
                  actionTarget: 'orders',
                });
                handleNavigate('order-received');
              }}
              onBackToCart={() => handleNavigate('cart')}
              onBackToShop={() => handleNavigate('store', 'top')}
              onViewAccountOrders={() => {
                setAccountSection('orders');
                handleNavigate('account', 'orders');
              }}
              onMessageAdminAboutOrder={
                authUser?.role !== 'admin' ? handleMessageAdminAboutOrder : undefined
              }
            />
          </>
        ) : activePage === 'support' ? (
          <CustomerSupportView
            isAuthenticated={canAccessStorefront}
            isAdmin={authUser?.role === 'admin'}
            supportCatalogProducts={canAccessStorefront ? supportCatalogProducts : []}
            actionBusyId={actionBusyId}
            onBack={() => handleNavigate('store', 'top')}
            onStartSupportMessage={handleStartSupportMessage}
            onAddToBag={canAccessStorefront ? handleAddToBag : undefined}
            onInspectProduct={canAccessStorefront ? handleInspectProduct : undefined}
          />
        ) : !isAuthenticated ? (
          <LandingWelcomeView
            onGetStarted={(role = 'customer') => setGateState({ open: true, role })}
          />
        ) : (
          <div>
            {canAccessStorefront && (storeNotice || errorMessage) && (
              <div className="max-w-[1280px] mx-auto px-6 pt-6 space-y-3">
                <StoreNoticeBanner
                  notice={storeNotice}
                  onAction={handleNoticeAction}
                  onDismiss={clearStoreNotice}
                />
                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-4 bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-xl"
                  >
                    <span>{errorMessage}</span>
                    <button
                      type="button"
                      onClick={clearError}
                      className="text-xs font-semibold underline underline-offset-2 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            )}

            <ShopArchiveView
              products={products}
              loading={loading}
              actionBusyId={actionBusyId}
              canAccessStorefront={canAccessStorefront}
              isAdmin={authUser?.role === 'admin'}
              onAddToBag={handleAddToBag}
              onOpenBag={() => setBagOpen(true)}
              onInspectProduct={handleInspectProduct}
              onMessageAdmin={handleMessageAdmin}
              onContactUs={handleContactUs}
              onOpenAdmin={() => handleNavigate('admin')}
              onOpenLedger={() => setLedgerState({ open: true, tab: 'inventory' })}
            />

            {/* Architectural Safeguards Strip */}
            <section
              id="materials"
              className="scroll-mt-16 max-w-[1280px] mx-auto px-6 py-12 sm:py-16 border-t border-slate-200/80"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-5 space-y-3">
                  <h2 className="text-2xl font-bold text-[#002B6B] tracking-tight text-balance">
                    Guaranteed sprint capacity &amp; direct developer chat.
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Dedicated engineering sprints and extension builds rely on strict capacity discipline and clear scoping. Talk directly with Abdulaziz Alemu inside your account portal or reserve capacity instantly.
                  </p>
                </div>

                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-5">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                    <Lock className="w-5 h-5 text-[#003B8E]" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-slate-950">10-Minute Slot Hold</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Adding a service creates a server-enforced hold so another client cannot claim your sprint window mid-checkout.
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                    <ShieldCheck className="w-5 h-5 text-[#EA580C]" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-slate-950">In-Platform Threads</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Discuss product specs, upload screenshots or PDFs, and receive private deliverable links directly inside Yara.
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                    <RefreshCw className="w-5 h-5 text-[#0066CC]" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-slate-950">Live Capacity Sync</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {streamConnected
                        ? 'Connected to live engineering ledger. Cancelled orders or expired holds return slots to catalog capacity.'
                        : 'Synchronizing live engineering capacity with platform.'}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {!isAuthenticated && gateState.open && (
          <EntryAccessGate
            initialRole={gateState.role}
            resetTokenFromUrl={resetTokenFromUrl}
            onAuthSuccess={(user, token, initialGuestMsg) => {
              setGateState({ open: false, role: 'customer' });
              handleAuthSuccess(user, token, initialGuestMsg);
            }}
            onClearUrlTokens={() => {
              setResetTokenFromUrl(null);
              if (window.location.search) {
                window.history.replaceState(null, '', '/');
              }
            }}
            onClose={() => setGateState((prev) => ({ ...prev, open: false }))}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1280px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-3">
            <img
              src="/assets/aistudio/Yara_Technologies_Logo_with_Digital_Swoosh_553a5101.png"
              alt="Yara Technologies"
              className="h-10 w-auto object-contain"
            />
            <span aria-hidden="true">·</span>
            <span>© 2026 Yara Technologies · Abdulaziz Alemu</span>
            <span aria-hidden="true">·</span>
            <span>abdulazizalemu0@gmail.com</span>
            <span aria-hidden="true">·</span>
            <span>+251902452700</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            {!isAuthenticated && (
              <>
                <button
                  type="button"
                  onClick={() => setGateState({ open: true, role: 'customer' })}
                  className="hover:text-[#003B8E] transition-colors cursor-pointer"
                >
                  Get Started
                </button>
                <a
                  href="/#landing-services"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavigate('store', 'landing-services');
                  }}
                  className="hover:text-[#003B8E] transition-colors"
                >
                  Services
                </a>
                <a
                  href="/support"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavigate('support');
                  }}
                  className="hover:text-[#003B8E] transition-colors"
                >
                  Customer Support
                </a>
                <button
                  type="button"
                  onClick={() => setGateState({ open: true, role: 'customer' })}
                  className="hover:text-[#003B8E] transition-colors cursor-pointer"
                >
                  Log in
                </button>
              </>
            )}

            {canAccessStorefront && (
              <>
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavigate('store', 'top');
                  }}
                  className="hover:text-[#003B8E] transition-colors"
                >
                  Shop
                </a>
                <button
                  type="button"
                  onClick={() => setLedgerState({ open: true, tab: 'inventory' })}
                  className="hover:text-[#003B8E] transition-colors cursor-pointer"
                >
                  Capacity Ledger
                </button>
                <button
                  type="button"
                  onClick={() => setLedgerState({ open: true, tab: 'orders' })}
                  className="hover:text-[#003B8E] transition-colors cursor-pointer"
                >
                  Orders Ledger
                </button>
                {authUser?.role !== 'admin' && (
                  <>
                    <a
                      href="/cart"
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavigate('cart');
                      }}
                      className="hover:text-[#003B8E] transition-colors"
                    >
                      Cart
                    </a>
                    <a
                      href="/support"
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavigate('support');
                      }}
                      className="hover:text-[#003B8E] transition-colors"
                    >
                      Customer Support
                    </a>
                    <a
                      href="/account"
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavigate('account');
                      }}
                      className="hover:text-[#003B8E] transition-colors"
                    >
                      My Account
                    </a>
                  </>
                )}
                {authUser?.role === 'admin' && (
                  <>
                    <a
                      href="/admin?tab=messages"
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavigate('admin', 'messages');
                      }}
                      className="hover:text-[#003B8E] transition-colors"
                    >
                      Messages
                    </a>
                    <a
                      href="/admin"
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavigate('admin');
                      }}
                      className="hover:text-[#003B8E] transition-colors"
                    >
                      Admin
                    </a>
                  </>
                )}
              </>
            )}

            <div
              aria-label="Social media"
              className="flex items-center gap-2 sm:pl-4 sm:border-l sm:border-slate-200"
            >
              <a
                href="https://x.com/Abdulaziz452700"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X (@Abdulaziz452700)"
                title="X: @Abdulaziz452700"
                data-testid="footer-social-x"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-600 hover:text-[#003B8E] hover:border-[#003B8E]/40 hover:bg-blue-50/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC]"
              >
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </a>
              <a
                href="https://www.tiktok.com/@yaratech2700"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="TikTok (@yaratech2700)"
                title="TikTok: @yaratech2700"
                data-testid="footer-social-tiktok"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-600 hover:text-[#003B8E] hover:border-[#003B8E]/40 hover:bg-blue-50/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC]"
              >
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
                </svg>
              </a>
              <a
                href="https://web.facebook.com/profile.php?id=61574891727999"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
                title="Facebook"
                data-testid="footer-social-facebook"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-600 hover:text-[#003B8E] hover:border-[#003B8E]/40 hover:bg-blue-50/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC]"
              >
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M13.5 21v-8.25h2.76l.41-3.2H13.5V7.5c0-.93.26-1.56 1.59-1.56h1.7V3.08A22.8 22.8 0 0 0 14.31 3c-2.45 0-4.13 1.5-4.13 4.24v2.31H7.4v3.2h2.78V21h3.32z" />
                </svg>
              </a>
            </div>
          </div>
        </div>
      </footer>

      {canAccessStorefront && (
        <>
          <CartDrawer
            isOpen={bagOpen}
            items={cart?.items ?? []}
            totals={cart?.totals ?? null}
            remainingHoldSeconds={remainingHoldSeconds}
            actionBusyId={actionBusyId}
            onClose={() => setBagOpen(false)}
            onUpdateQty={updateCartQty}
            onClearCart={clearCart}
            onViewCartPage={() => handleNavigate('cart')}
            onProceedToCheckout={() => handleNavigate('checkout')}
          />

          <LedgerModal
            isOpen={ledgerState.open}
            activeTab={ledgerState.tab}
            onTabChange={(tab) => setLedgerState({ open: true, tab })}
            products={products}
            myOrders={myOrders}
            recentActivity={recentActivity}
            streamConnected={streamConnected}
            isRestocking={actionBusyId === 'restock'}
            canRestock={authUser?.role === 'admin'}
            onRestock={restockCatalog}
            onClose={() => setLedgerState((prev) => ({ ...prev, open: false }))}
          />
        </>
      )}
    </div>
  );
}

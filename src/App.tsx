import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Lock, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { AdminPage } from './admin/AdminPage';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { Header, type AppPage } from './components/Header';
import { LedgerModal } from './components/LedgerModal';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { AccountPage } from './customer/AccountPage';
import { useStorefront } from './hooks/useStorefront';
import type { PublicUser } from './lib/auth';
import { formatCurrency } from './lib/inventory';
import type { ProductCategory, ProductPublicView } from './lib/types';

const HERO_IMAGE = '/src/assets/images/hero_yara_workspace_1796360625763.jpg';

const CATEGORIES: Array<'All' | ProductCategory> = [
  'All',
  'Software & Web Apps',
  'Browser Extensions & Plugins',
  'APIs, Cloud & Integrations',
  'AI Systems & Automations',
  'UI/UX & Productivity Systems',
  'Maintenance & Retainers',
];

const CATEGORY_META: Record<
  ProductCategory,
  { description: string; startingPriceCents: number; turnaround: string }
> = {
  'Software & Web Apps': {
    description:
      'Full-stack micro-SaaS applications, client portals, inventory systems, and bespoke web software built with React, TypeScript, and SQL.',
    startingPriceCents: 4800000,
    turnaround: '2–4 weeks delivery',
  },
  'Browser Extensions & Plugins': {
    description:
      'Manifest V3 Chrome and Edge browser extensions plus custom VS Code, Figma, WordPress, and Shopify plugins with full source code.',
    startingPriceCents: 2200000,
    turnaround: '7–14 days delivery',
  },
  'APIs, Cloud & Integrations': {
    description:
      'Payment gateways (Chapa, Telebirr, card tokenization), verified webhooks, containerized backend APIs, and CI/CD cloud setups.',
    startingPriceCents: 2400000,
    turnaround: '7–14 days delivery',
  },
  'AI Systems & Automations': {
    description:
      'Document-grounded RAG assistants, structured data pipelines, and automated workflows wired to email, CRM, and operational tools.',
    startingPriceCents: 3500000,
    turnaround: '2 weeks delivery',
  },
  'UI/UX & Productivity Systems': {
    description:
      'Reusable Figma design systems, high-contrast storefront layouts, brand tokens, and structured Notion operations workspaces.',
    startingPriceCents: 1850000,
    turnaround: '7–12 days delivery',
  },
  'Maintenance & Retainers': {
    description:
      'Dedicated monthly engineering hours covering priority bug resolution, security patching, monitoring, and direct technical advisory.',
    startingPriceCents: 3200000,
    turnaround: 'Monthly SLA slot',
  },
};

const SERVICE_CATEGORIES = CATEGORIES.filter(
  (c): c is ProductCategory => c !== 'All'
);

function getInitialPage(): AppPage {
  if (typeof window === 'undefined') return 'store';
  const pathname = window.location.pathname;
  const hash = window.location.hash;
  const params = new URLSearchParams(window.location.search);

  if (pathname === '/admin' || hash === '#admin') return 'admin';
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
    return 'account';
  }
  return 'store';
}

export default function App() {
  const [authUser, setAuthUser] = useState<PublicUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);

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
    actionBusyId,
    streamConnected,
    updateCartQty,
    clearCart,
    submitCheckout,
    restockCatalog,
    fetchCatalog,
  } = useStorefront(authToken);

  const [activePage, setActivePage] = useState<AppPage>(() => getInitialPage());
  const [selectedCategory, setSelectedCategory] = useState<'All' | ProductCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectedProductId, setInspectedProductId] = useState<string | null>(null);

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
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [ledgerState, setLedgerState] = useState<{ open: boolean; tab: 'inventory' | 'orders' }>({
    open: false,
    tab: 'inventory',
  });

  useEffect(() => {
    const syncFromLocation = () => {
      setActivePage(getInitialPage());
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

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
      void fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: verifyToken }),
      })
        .then(async (r) => {
          const data = await r.json();
          if (!active) return;
          if (r.ok && data.user) {
            setAuthUser((prev) =>
              prev && prev.id === data.user.id ? data.user : prev
            );
            setAuthBanner({
              tone: 'success',
              text: `Email verified for ${data.user.email}.`,
            });
          } else {
            setAuthBanner({
              tone: 'error',
              text: data?.message || 'Email verification link expired or invalid.',
            });
          }
          window.history.replaceState(null, '', '/account');
          setActivePage('account');
        })
        .catch(() => {});
    } else if (magicToken) {
      void fetch('/api/auth/magic-link/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: magicToken }),
      })
        .then(async (r) => {
          const data = await r.json();
          if (!active) return;
          if (r.ok && data.user && data.token) {
            setAuthUser(data.user);
            setAuthToken(data.token);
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
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, []);

  const handleNavigate = useCallback((page: AppPage, anchor?: string) => {
    setActivePage(page);
    if (page === 'account') {
      if (window.location.pathname !== '/account') {
        window.history.pushState(null, '', '/account');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (page === 'admin') {
      if (window.location.pathname !== '/admin') {
        window.history.pushState(null, '', '/admin');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const nextUrl = anchor && anchor !== 'top' ? `/#${anchor}` : '/';
    if (window.location.pathname + window.location.hash !== nextUrl) {
      window.history.pushState(null, '', nextUrl);
    }
    if (anchor && anchor !== 'top') {
      window.requestAnimationFrame(() => {
        const el = document.getElementById(anchor);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleMessageAdmin = useCallback(
    (product: ProductPublicView) => {
      setPendingGeneralContact(false);
      setPendingProductId(product.id);
      setActivePage('account');
      window.history.pushState(null, '', `/account?product=${encodeURIComponent(product.id)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleContactUs = useCallback(() => {
    setPendingProductId(null);
    setPendingGeneralContact(true);
    setActivePage('account');
    window.history.pushState(null, '', '/account?contact=general');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAuthSuccess = useCallback((user: PublicUser, token: string) => {
    setAuthUser(user);
    setAuthToken(token);
  }, []);

  const handleLogout = useCallback(() => {
    setAuthUser(null);
    setAuthToken(null);
    setCustomerUnreadCount(0);
    setAdminUnreadCount(0);
  }, []);

  const pendingProduct = useMemo(
    () => products.find((p) => p.id === pendingProductId) ?? null,
    [products, pendingProductId]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.tagline.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [products, searchQuery, selectedCategory]);

  const inspectedProduct = useMemo(
    () => products.find((p) => p.id === inspectedProductId) ?? null,
    [products, inspectedProductId]
  );

  const handleAddToBag = async (product: ProductPublicView) => {
    const res = await updateCartQty(product.id, product.myReservedQty + 1);
    if (res.ok) {
      setBagOpen(true);
    }
  };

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
        {activePage === 'account' ? (
          <AccountPage
            authUser={authUser}
            authToken={authToken}
            pendingProduct={pendingProduct}
            pendingGeneralContact={pendingGeneralContact}
            initialConversationId={initialConversationId}
            resetTokenFromUrl={resetTokenFromUrl}
            liveMailConfigured={liveMailConfigured}
            onAuthSuccess={handleAuthSuccess}
            onUserUpdated={(updated) => setAuthUser(updated)}
            onLogout={handleLogout}
            onConsumeIntent={() => {
              setPendingProductId(null);
              setPendingGeneralContact(false);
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
            onBackToServices={() => handleNavigate('store', 'collection')}
            onInspectProduct={(productId) => {
              setInspectedProductId(productId);
              handleNavigate('store', 'collection');
            }}
            onUnreadCountChange={setCustomerUnreadCount}
          />
        ) : activePage === 'admin' ? (
          <AdminPage
            authUser={authUser}
            authToken={authToken}
            sessionId={sessionId}
            onAuthSuccess={handleAuthSuccess}
            onLogout={handleLogout}
            onBackToServices={() => handleNavigate('store', 'collection')}
            onCatalogMutated={fetchCatalog}
            onUnreadCountChange={setAdminUnreadCount}
          />
        ) : (
          <>
            {/* Section 1: Engineering Service Provider Hero */}
            <section className="max-w-[1280px] mx-auto px-6 pt-8 pb-12 sm:pt-12 sm:pb-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
                <div className="lg:col-span-5 flex flex-col justify-between bg-white border border-slate-200 rounded-2xl p-7 sm:p-10">
                  <div className="space-y-5">
                    <p className="text-xs font-semibold text-[#C2410C]">
                      Yara Engineering Studio · Live Sprint Capacity (ETB)
                    </p>
                    <h1
                      className="font-bold text-[#002B6B] tracking-tight leading-[1.08] text-balance"
                      style={{ fontSize: 'clamp(2.15rem, 3.5vw, 3.25rem)' }}
                    >
                      Custom software &amp; extensions built to ship.
                    </h1>
                    <p className="text-[15px] sm:text-base text-slate-600 leading-relaxed max-w-[46ch]">
                      Full-stack web apps, Chrome &amp; IDE extensions, payment APIs, AI automations, UI systems, and monthly engineering retainers priced in Ethiopian Birr with live slot reservation and direct in-platform messaging.
                    </p>
                  </div>

                  <div className="pt-8 space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href="#collection"
                        className="inline-flex items-center gap-2 min-h-[44px] px-6 py-2.5 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] focus-visible:ring-offset-2"
                      >
                        <span>Explore Services</span>
                        <ArrowRight className="w-4 h-4 text-orange-300" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={handleContactUs}
                        className="inline-flex items-center min-h-[44px] px-4 py-2.5 text-sm font-medium text-[#003B8E] bg-blue-50/90 hover:bg-blue-100 border border-blue-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC]"
                      >
                        Message Admin
                      </button>
                    </div>

                    <p className="text-xs text-slate-500 tabular-nums">
                      Complimentary onboarding over ETB 25,000 ·{' '}
                      <button
                        type="button"
                        onClick={() => setLedgerState({ open: true, tab: 'inventory' })}
                        className="font-medium text-[#003B8E] hover:underline underline-offset-2 cursor-pointer"
                      >
                        View Capacity Ledger
                      </button>
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-slate-200 bg-slate-200 aspect-[16/9] lg:aspect-auto lg:min-h-[440px]">
                  <img
                    src={HERO_IMAGE}
                    alt="Yara Technologies engineering workspace showcasing software architecture, extensions, and API dashboards"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </section>

            {/* Section 2: Service Categories & Bookable Offerings */}
            <section id="collection" className="scroll-mt-16 max-w-[1280px] mx-auto px-6 py-10 sm:py-14 border-t border-slate-200/80">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-7">
                <div className="space-y-1.5">
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#002B6B] tracking-tight">
                    Service Categories &amp; Packages
                  </h2>
                  <p className="text-sm text-slate-600 max-w-2xl">
                    Browse our six core engineering disciplines priced in ETB. Reserve a live sprint slot or click Message admin on any package to negotiate custom deliverables inside the platform.
                  </p>
                </div>

                <div className="relative w-full md:w-72">
                  <label htmlFor="catalog-search" className="sr-only">
                    Search services
                  </label>
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="catalog-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search service, extension, or SKU..."
                    className="w-full min-h-[40px] pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                  />
                </div>
              </div>

              {/* 6 Service Categories Directory Grid */}
              <div
                data-testid="service-categories-grid"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-7"
              >
                {SERVICE_CATEGORIES.map((category) => {
                  const meta = CATEGORY_META[category];
                  const isActive = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setSelectedCategory(isActive ? 'All' : category)}
                      className={`text-left rounded-xl p-5 border transition-colors flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] ${
                        isActive
                          ? 'bg-blue-50/70 border-[#003B8E] shadow-sm'
                          : 'bg-white border-slate-200 hover:border-[#0066CC]/60'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-baseline justify-between gap-3">
                          <h3 className="text-sm font-semibold text-[#002B6B]">{category}</h3>
                          <span className="font-mono tabular-nums text-xs font-semibold text-[#C2410C] whitespace-nowrap shrink-0">
                            From {formatCurrency(meta.startingPriceCents)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">{meta.description}</p>
                      </div>
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                        <span>{meta.turnaround}</span>
                        <span className="font-medium text-[#003B8E]">
                          {isActive ? 'Showing category' : 'Filter services →'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Interactive Category Filter Bar */}
              <div className="mb-7 space-y-2.5">
                <div className="max-w-full overflow-x-auto pb-1">
                  <div
                    role="tablist"
                    aria-label="Filter services by category"
                    className="inline-flex items-center gap-1.5 p-1 bg-slate-200/70 rounded-xl whitespace-nowrap"
                  >
                    {CATEGORIES.map((category) => {
                      const active = selectedCategory === category;
                      return (
                        <button
                          key={category}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedCategory(category)}
                          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] ${
                            active
                              ? 'bg-[#003B8E] text-white shadow-sm'
                              : 'text-slate-600 hover:text-[#003B8E]'
                          }`}
                        >
                          {category}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {selectedCategory !== 'All' && (
                  <p className="text-xs text-slate-600 max-w-3xl leading-relaxed tabular-nums">
                    <strong className="font-semibold text-[#002B6B]">{selectedCategory}:</strong>{' '}
                    {CATEGORY_META[selectedCategory].description} (Starting from{' '}
                    {formatCurrency(CATEGORY_META[selectedCategory].startingPriceCents)} ·{' '}
                    {CATEGORY_META[selectedCategory].turnaround})
                  </p>
                )}
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mb-6 flex items-center justify-between gap-4 bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-xl"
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

              {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="bg-white border border-slate-200 rounded-xl overflow-hidden h-[400px] animate-pulse"
                    >
                      <div className="aspect-[4/3] bg-slate-200" />
                      <div className="p-5 space-y-3">
                        <div className="h-3 w-28 bg-slate-200 rounded" />
                        <div className="h-5 w-48 bg-slate-200 rounded" />
                        <div className="h-10 w-full bg-slate-100 rounded-lg mt-4" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
                  <p className="text-base font-semibold text-slate-950">No services match your filter</p>
                  <p className="text-sm text-slate-600">
                    Try clearing your search term or selecting All categories.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('All');
                      setSearchQuery('');
                    }}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-[#003B8E] rounded-lg hover:bg-[#002B6B] transition-colors cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                  {filteredProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isBusy={actionBusyId === product.id}
                      onAddToBag={handleAddToBag}
                      onOpenBag={() => setBagOpen(true)}
                      onInspect={(p) => setInspectedProductId(p.id)}
                      onMessageAdmin={handleMessageAdmin}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Section 3: Sprint Allocation & Direct Communication Guarantees */}
            <section id="materials" className="scroll-mt-16 max-w-[1280px] mx-auto px-6 py-12 sm:py-16 border-t border-slate-200/80">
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
                      Booking a service creates a server-enforced soft lock so another client cannot claim your sprint window mid-checkout.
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
                        ? 'Connected to live engineering ledger. Unconfirmed holds automatically release slots back to available capacity.'
                        : 'Synchronizing live engineering capacity with platform.'}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Section 4: Quiet Footer */}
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
            <a
              href="/#collection"
              onClick={(e) => {
                e.preventDefault();
                handleNavigate('store', 'collection');
              }}
              className="hover:text-[#003B8E] transition-colors"
            >
              Services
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
              Bookings
            </button>
            <button
              type="button"
              onClick={handleContactUs}
              className="hover:text-[#003B8E] transition-colors cursor-pointer"
            >
              Contact us
            </button>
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
          </div>
        </div>
      </footer>

      <ProductDetailModal
        product={inspectedProduct}
        isBusy={inspectedProduct ? actionBusyId === inspectedProduct.id : false}
        onClose={() => setInspectedProductId(null)}
        onReserve={updateCartQty}
        onOpenBag={() => setBagOpen(true)}
        onMessageAdmin={handleMessageAdmin}
      />

      <CartDrawer
        isOpen={bagOpen}
        items={cart?.items ?? []}
        totals={cart?.totals ?? null}
        remainingHoldSeconds={remainingHoldSeconds}
        actionBusyId={actionBusyId}
        onClose={() => setBagOpen(false)}
        onUpdateQty={updateCartQty}
        onClearCart={clearCart}
        onProceedToCheckout={() => {
          setBagOpen(false);
          setCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        isOpen={checkoutOpen}
        items={cart?.items ?? []}
        totals={cart?.totals ?? null}
        remainingHoldSeconds={remainingHoldSeconds}
        onClose={() => setCheckoutOpen(false)}
        onSubmitCheckout={submitCheckout}
        onViewOrders={() => setLedgerState({ open: true, tab: 'orders' })}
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
    </div>
  );
}

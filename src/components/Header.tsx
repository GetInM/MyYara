import { LogOut, ShoppingCart } from 'lucide-react';
import type { PublicUser } from '../lib/auth';

export type AppPage =
  | 'store'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'order-received'
  | 'account'
  | 'admin';

interface HeaderProps {
  activePage: AppPage;
  bagCount: number;
  authUser: PublicUser | null;
  customerUnreadCount?: number;
  adminUnreadCount?: number;
  onNavigate: (page: AppPage, anchorOrSlug?: string) => void;
  onContactUs: () => void;
  onOpenBag: () => void;
  onOpenLedger: (tab: 'inventory' | 'orders') => void;
  onOpenGate?: (role?: 'customer' | 'admin' | 'guest') => void;
  onLogout?: () => void;
}

export function Header({
  activePage,
  bagCount,
  authUser,
  customerUnreadCount = 0,
  adminUnreadCount = 0,
  onNavigate,
  onContactUs,
  onOpenBag,
  onOpenLedger,
  onOpenGate,
  onLogout,
}: HeaderProps) {
  const isAuthenticated = Boolean(authUser);
  const isGuest = authUser?.role === 'customer' && Boolean(authUser.isGuest);
  const isAdmin = authUser?.role === 'admin';
  const isShopActive = activePage === 'store' || activePage === 'product';
  const isCartFlowActive =
    activePage === 'cart' || activePage === 'checkout' || activePage === 'order-received';

  const scrollToLandingSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Logo */}
        <a
          href={!isAuthenticated ? '/' : isGuest ? '/account' : '/'}
          onClick={(e) => {
            e.preventDefault();
            if (!isAuthenticated) {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
            if (isGuest) {
              onNavigate('account');
              return;
            }
            onNavigate(isAdmin ? 'admin' : 'store', 'top');
          }}
          className="inline-flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
        >
          <img
            src="/assets/aistudio/Yara_Technologies_Logo_with_Digital_Swoosh_553a5101.png"
            alt="Yara Technologies"
            className="h-12 w-auto object-contain"
          />
        </a>

        {/* Zone 2 & Zone 3 */}
        {!isAuthenticated ? (
          <>
            <nav
              aria-label="Primary"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
            >
              <a
                href="/"
                data-testid="public-nav-home"
                onClick={(e) => {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="text-[#003B8E] font-semibold underline underline-offset-4 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
              >
                Home
              </a>
              <a
                href="/#landing-services"
                data-testid="public-nav-services"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToLandingSection('landing-services');
                }}
                className="hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
              >
                Services
              </a>
              <a
                href="/#landing-extensions"
                data-testid="public-nav-extensions"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToLandingSection('landing-extensions');
                }}
                className="hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
              >
                Extensions
              </a>
              <button
                type="button"
                data-testid="public-nav-contact"
                onClick={() => onOpenGate?.('guest')}
                className="hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
              >
                Contact us
              </button>
              <button
                type="button"
                data-testid="public-nav-admin"
                onClick={() => onOpenGate?.('admin')}
                className="hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
              >
                Admin
              </button>
            </nav>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                data-testid="header-get-started-btn"
                onClick={() => onOpenGate?.('customer')}
                className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] focus-visible:ring-offset-2"
              >
                Get Started
              </button>
            </div>
          </>
        ) : isGuest ? (
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs font-medium text-slate-600 whitespace-nowrap">
              Guest Messaging · {authUser?.fullName}
            </span>
            {onLogout && (
              <button
                type="button"
                data-testid="guest-unlock-login"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign In / Sign Up</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <nav
              aria-label="Primary"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
            >
              <a
                href="/"
                data-testid="nav-shop"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('store', 'top');
                }}
                aria-current={isShopActive ? 'page' : undefined}
                className={`hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm ${
                  isShopActive ? 'text-[#003B8E] font-semibold underline underline-offset-4' : ''
                }`}
              >
                Shop
              </a>

              {!isAdmin && (
                <>
                  <a
                    href="/#shop-archive"
                    data-testid="nav-services"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('store', 'shop-archive');
                    }}
                    className="hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
                  >
                    Services
                  </a>
                  <a
                    href="/cart"
                    data-testid="nav-cart"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('cart');
                    }}
                    aria-current={isCartFlowActive ? 'page' : undefined}
                    className={`hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm ${
                      isCartFlowActive ? 'text-[#003B8E] font-semibold underline underline-offset-4' : ''
                    }`}
                  >
                    Cart
                  </a>
                  <button
                    type="button"
                    data-testid="nav-contact-us"
                    onClick={onContactUs}
                    className="hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
                  >
                    Contact us
                  </button>
                  <a
                    href="/account"
                    data-testid="nav-account"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('account');
                    }}
                    aria-current={activePage === 'account' ? 'page' : undefined}
                    className={`inline-flex items-center gap-1.5 hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm ${
                      activePage === 'account' ? 'text-[#003B8E] font-semibold underline underline-offset-4' : ''
                    }`}
                  >
                    <span>My Account</span>
                    {customerUnreadCount > 0 && (
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-[#C2410C]">
                        ({customerUnreadCount})
                      </span>
                    )}
                  </a>
                </>
              )}

              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenLedger('inventory')}
                    className="hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
                  >
                    Capacity
                  </button>
                  <a
                    href="/admin"
                    data-testid="nav-admin"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('admin');
                    }}
                    aria-current={activePage === 'admin' ? 'page' : undefined}
                    className={`inline-flex items-center gap-1.5 hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm ${
                      activePage === 'admin' ? 'text-[#003B8E] font-semibold underline underline-offset-4' : ''
                    }`}
                  >
                    <span>Admin Console</span>
                    {adminUnreadCount > 0 && (
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-[#C2410C]">
                        ({adminUnreadCount})
                      </span>
                    )}
                  </a>
                </>
              )}
            </nav>

            {/* Zone 3: Mini-Cart & Sign Out */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                data-testid="header-cart-btn"
                onClick={onOpenBag}
                aria-label={`Open shopping cart (${bagCount} items)`}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#003B8E] rounded-lg hover:bg-[#002B6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] focus-visible:ring-offset-2"
              >
                <ShoppingCart className="w-4 h-4 text-orange-300" aria-hidden="true" />
                <span className="tabular-nums">Cart ({bagCount})</span>
              </button>
              {onLogout && (
                <button
                  type="button"
                  data-testid="header-signout"
                  onClick={onLogout}
                  aria-label="Sign Out"
                  className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Mobile compact navigation strip for unauthenticated visitors */}
      {!isAuthenticated && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-slate-100 bg-white px-4 py-2 flex items-center justify-between gap-3 text-xs font-medium text-slate-600 overflow-x-auto"
        >
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="whitespace-nowrap shrink-0 text-[#003B8E] font-semibold"
          >
            Home
          </a>
          <a
            href="/#landing-services"
            onClick={(e) => {
              e.preventDefault();
              scrollToLandingSection('landing-services');
            }}
            className="whitespace-nowrap shrink-0 hover:text-[#003B8E]"
          >
            Services
          </a>
          <a
            href="/#landing-extensions"
            onClick={(e) => {
              e.preventDefault();
              scrollToLandingSection('landing-extensions');
            }}
            className="whitespace-nowrap shrink-0 hover:text-[#003B8E]"
          >
            Extensions
          </a>
          <button
            type="button"
            onClick={() => onOpenGate?.('guest')}
            className="whitespace-nowrap shrink-0 hover:text-[#003B8E] cursor-pointer"
          >
            Contact us
          </button>
          <button
            type="button"
            onClick={() => onOpenGate?.('admin')}
            className="whitespace-nowrap shrink-0 hover:text-[#003B8E] cursor-pointer"
          >
            Admin
          </button>
        </nav>
      )}

      {/* Mobile compact navigation strip (registered Customers and Admins only) */}
      {isAuthenticated && !isGuest && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-slate-100 bg-white px-4 py-2 flex items-center justify-between gap-3 text-xs font-medium text-slate-600 overflow-x-auto"
        >
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('store', 'top');
            }}
            className="whitespace-nowrap shrink-0 hover:text-[#003B8E]"
          >
            Shop
          </a>
          {!isAdmin && (
            <>
              <a
                href="/#shop-archive"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('store', 'shop-archive');
                }}
                className="whitespace-nowrap shrink-0 hover:text-[#003B8E]"
              >
                Services
              </a>
              <button
                type="button"
                onClick={onContactUs}
                className="whitespace-nowrap shrink-0 hover:text-[#003B8E] cursor-pointer"
              >
                Contact us
              </button>
              <a
                href="/account"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('account');
                }}
                className="whitespace-nowrap shrink-0 hover:text-[#003B8E]"
              >
                My Account
                {customerUnreadCount > 0 ? ` (${customerUnreadCount})` : ''}
              </a>
            </>
          )}
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => onOpenLedger('inventory')}
                className="whitespace-nowrap shrink-0 hover:text-[#003B8E] cursor-pointer"
              >
                Capacity
              </button>
              <a
                href="/admin"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('admin');
                }}
                className="whitespace-nowrap shrink-0 hover:text-[#003B8E]"
              >
                Admin
                {adminUnreadCount > 0 ? ` (${adminUnreadCount})` : ''}
              </a>
            </>
          )}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="whitespace-nowrap shrink-0 text-slate-600 hover:text-[#003B8E] cursor-pointer"
            >
              Sign Out
            </button>
          )}
        </nav>
      )}
    </header>
  );
}

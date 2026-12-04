import { ShoppingBag } from 'lucide-react';
import type { PublicUser } from '../lib/auth';

export type AppPage = 'store' | 'account' | 'admin';

interface HeaderProps {
  activePage: AppPage;
  bagCount: number;
  authUser: PublicUser | null;
  customerUnreadCount?: number;
  adminUnreadCount?: number;
  onNavigate: (page: AppPage, anchor?: string) => void;
  onContactUs: () => void;
  onOpenBag: () => void;
  onOpenLedger: (tab: 'inventory' | 'orders') => void;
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
}: HeaderProps) {
  const accountLabel =
    authUser?.role === 'customer'
      ? authUser.fullName.split(' ')[0] || 'Account'
      : 'Account';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Logo */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('store', 'top');
          }}
          className="inline-flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
        >
          <img
            src="/assets/aistudio/Yara_Technologies_Logo_with_Digital_Swoosh_553a5101.png"
            alt="Yara Technologies"
            className="h-13 w-auto object-contain"
          />
        </a>

        {/* Zone 2: 5 concise single-line text links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <a
            href="/#collection"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('store', 'collection');
            }}
            aria-current={activePage === 'store' ? 'page' : undefined}
            className={`hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm ${
              activePage === 'store' ? 'text-[#003B8E] font-semibold' : ''
            }`}
          >
            Services
          </a>
          <button
            type="button"
            onClick={() => onOpenLedger('inventory')}
            className="hover:text-[#003B8E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
          >
            Capacity
          </button>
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
            <span>{accountLabel}</span>
            {customerUnreadCount > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-semibold text-[#C2410C]">
                ({customerUnreadCount})
              </span>
            )}
          </a>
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
            <span>Admin</span>
            {adminUnreadCount > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-semibold text-[#C2410C]">
                ({adminUnreadCount})
              </span>
            )}
          </a>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenBag}
            aria-label={`Open service booking bag (${bagCount} slots)`}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#003B8E] rounded-lg hover:bg-[#002B6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] focus-visible:ring-offset-2"
          >
            <ShoppingBag className="w-4 h-4 text-orange-300" aria-hidden="true" />
            <span className="tabular-nums">Bag ({bagCount})</span>
          </button>
        </div>
      </div>

      {/* Mobile compact navigation strip */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden border-t border-slate-100 bg-white px-4 py-2 flex items-center justify-between gap-3 text-xs font-medium text-slate-600 overflow-x-auto"
      >
        <a
          href="/#collection"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('store', 'collection');
          }}
          className="whitespace-nowrap shrink-0 hover:text-[#003B8E]"
        >
          Services
        </a>
        <button
          type="button"
          onClick={() => onOpenLedger('inventory')}
          className="whitespace-nowrap shrink-0 hover:text-[#003B8E] cursor-pointer"
        >
          Capacity
        </button>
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
          {accountLabel}
          {customerUnreadCount > 0 ? ` (${customerUnreadCount})` : ''}
        </a>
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
      </nav>
    </header>
  );
}

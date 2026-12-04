import { ArrowRight, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatCurrency,
  queryAndSortProducts,
  WOO_SERVICE_TYPE_META,
} from '../lib/inventory';
import type {
  ProductCategory,
  ProductPublicView,
  WooServiceType,
  WooSortOption,
} from '../lib/types';
import { ProductCard } from './ProductCard';

const HERO_IMAGE = '/src/assets/images/hero_yara_workspace_1796360625763.jpg';

const SERVICE_CATEGORIES: ProductCategory[] = [
  'Software & Web Apps',
  'Browser Extensions & Plugins',
  'APIs, Cloud & Integrations',
  'AI Systems & Automations',
  'UI/UX & Productivity Systems',
  'Maintenance & Retainers',
];

const PRICE_RANGES = [
  { id: 'all', label: 'All ETB prices', minCents: undefined, maxCents: undefined },
  { id: 'under-25k', label: 'Up to ETB 25,000', minCents: undefined, maxCents: 2500000 },
  { id: '25k-45k', label: 'ETB 25,000 – ETB 45,000', minCents: 2500000, maxCents: 4500000 },
  { id: 'over-45k', label: 'Over ETB 45,000', minCents: 4500000, maxCents: undefined },
] as const;

interface ShopArchiveViewProps {
  products: ProductPublicView[];
  loading: boolean;
  actionBusyId: string | null;
  canAccessStorefront: boolean;
  isAdmin: boolean;
  onAddToBag: (product: ProductPublicView) => void;
  onOpenBag: () => void;
  onInspectProduct: (product: ProductPublicView) => void;
  onMessageAdmin: (product: ProductPublicView) => void;
  onContactUs: () => void;
  onOpenAdmin: () => void;
  onOpenLedger: () => void;
}

const SERVICE_TYPES: WooServiceType[] = [
  'booking',
  'digital',
  'integration',
  'subscription',
];

export function ShopArchiveView({
  products,
  loading,
  actionBusyId,
  canAccessStorefront,
  isAdmin,
  onAddToBag,
  onOpenBag,
  onInspectProduct,
  onMessageAdmin,
  onContactUs,
  onOpenAdmin,
  onOpenLedger,
}: ShopArchiveViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<'All' | ProductCategory>('All');
  const [selectedServiceType, setSelectedServiceType] = useState<'All' | WooServiceType>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [priceRangeId, setPriceRangeId] = useState<(typeof PRICE_RANGES)[number]['id']>('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [orderby, setOrderby] = useState<WooSortOption>('menu_order');

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: products.length };
    for (const cat of SERVICE_CATEGORIES) {
      counts[cat] = products.filter((p) => p.category === cat).length;
    }
    return counts;
  }, [products]);

  const serviceTypeCounts = useMemo(() => {
    const counts: Record<string, number> = { All: products.length };
    for (const st of SERVICE_TYPES) {
      counts[st] = products.filter((p) => p.serviceType === st).length;
    }
    return counts;
  }, [products]);

  const activePriceRange =
    PRICE_RANGES.find((r) => r.id === priceRangeId) ?? PRICE_RANGES[0];

  const filteredProducts = useMemo(
    () =>
      queryAndSortProducts(products, {
        category: selectedCategory,
        serviceType: selectedServiceType,
        search: searchQuery,
        minPriceCents: activePriceRange.minCents,
        maxPriceCents: activePriceRange.maxCents,
        inStockOnly,
        orderby,
      }),
    [
      products,
      selectedCategory,
      selectedServiceType,
      searchQuery,
      activePriceRange.minCents,
      activePriceRange.maxCents,
      inStockOnly,
      orderby,
    ]
  );

  const hasActiveFilters =
    selectedCategory !== 'All' ||
    selectedServiceType !== 'All' ||
    searchQuery.trim().length > 0 ||
    priceRangeId !== 'all' ||
    inStockOnly ||
    orderby !== 'menu_order';

  const resetFilters = () => {
    setSelectedCategory('All');
    setSelectedServiceType('All');
    setSearchQuery('');
    setPriceRangeId('all');
    setInStockOnly(false);
    setOrderby('menu_order');
  };

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 sm:py-10 space-y-10">
      {/* Compact WooCommerce Storefront Hero Banner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-7 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3.5">
            <p className="text-xs font-semibold text-[#C2410C]">
              Yara Technologies Storefront · Ethiopian Birr (ETB)
            </p>
            <h1
              className="font-bold text-[#002B6B] tracking-tight leading-[1.1] text-balance"
              style={{ fontSize: 'clamp(1.9rem, 3vw, 2.75rem)' }}
            >
              Custom software &amp; extensions built to ship.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-[44ch]">
              Browse engineering services like products: filter by discipline or ETB budget, inspect full specifications, reserve live sprint slots in your cart, or message admin directly.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#shop-archive"
                tabIndex={canAccessStorefront ? undefined : -1}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors whitespace-nowrap"
              >
                <span>Browse Shop Catalog</span>
                <ArrowRight className="w-4 h-4 text-orange-300" aria-hidden="true" />
              </a>
              {isAdmin ? (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="inline-flex items-center min-h-[42px] px-4 py-2 text-sm font-medium text-[#003B8E] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Open WP Admin Console
                </button>
              ) : (
                <button
                  type="button"
                  tabIndex={canAccessStorefront ? undefined : -1}
                  onClick={onContactUs}
                  className="inline-flex items-center min-h-[42px] px-4 py-2 text-sm font-medium text-[#003B8E] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Message Admin
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 tabular-nums">
              Complimentary onboarding over {formatCurrency(2500000)} ·{' '}
              <button
                type="button"
                tabIndex={canAccessStorefront ? undefined : -1}
                onClick={onOpenLedger}
                className="font-medium text-[#003B8E] hover:underline underline-offset-2 cursor-pointer"
              >
                View Capacity Ledger
              </button>
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-slate-200 bg-slate-200 aspect-[16/9] lg:aspect-auto lg:min-h-[340px]">
          <img
            src={HERO_IMAGE}
            alt="Yara Technologies software engineering studio workspace"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* WooCommerce Service Models Strip: Different Ways to Purchase */}
      {canAccessStorefront && (
        <section aria-label="WooCommerce Service Models" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {SERVICE_TYPES.map((st, idx) => {
            const meta = WOO_SERVICE_TYPE_META[st];
            const active = selectedServiceType === st;
            return (
              <button
                key={st}
                type="button"
                data-testid={`service-model-${st}`}
                onClick={() => {
                  setSelectedServiceType(active ? 'All' : st);
                  const el = document.getElementById('shop-archive');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`text-left p-5 rounded-2xl border transition-colors flex flex-col justify-between gap-2.5 cursor-pointer ${
                  active
                    ? 'bg-blue-50/80 border-[#003B8E] shadow-sm'
                    : 'bg-white border-slate-200 hover:border-[#0066CC]'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#C2410C]">
                      0{idx + 1}. Service Type
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {serviceTypeCounts[st] ?? 0} items
                    </span>
                  </div>
                  <h2 className="text-sm font-bold text-[#002B6B]">{meta.label}</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">{meta.description}</p>
                </div>
                <span className="text-xs font-semibold text-[#003B8E]">
                  {active ? 'Showing selected model' : 'Filter catalog →'}
                </span>
              </button>
            );
          })}
        </section>
      )}

      {/* WooCommerce Shop Archive Layout: Faceted Sidebar + Product Grid */}
      {canAccessStorefront && (
        <section
          id="shop-archive"
          aria-label="Shop Archive"
          className="scroll-mt-20 pt-2 border-t border-slate-200/80 grid grid-cols-1 lg:grid-cols-12 gap-7 items-start"
        >
          {/* Left WooCommerce Filter Sidebar */}
          <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-5 space-y-6 lg:sticky lg:top-22">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <span className="inline-flex items-center gap-2 text-sm font-bold text-[#002B6B]">
                <SlidersHorizontal className="w-4 h-4 text-[#C2410C]" aria-hidden="true" />
                <span>Filter Services</span>
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#003B8E] hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {/* Search Widget */}
            <div className="space-y-2">
              <label htmlFor="woo-shop-search" className="block text-xs font-semibold text-slate-700">
                Search Catalog
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="woo-shop-search"
                  data-testid="shop-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Title, SKU, stack..."
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
              </div>
            </div>

            {/* Product Categories Widget */}
            <div className="space-y-2">
              <h2 className="text-xs font-semibold text-slate-700">Product Categories</h2>
              <ul className="space-y-1 text-xs">
                <li>
                  <button
                    type="button"
                    data-testid="filter-cat-All"
                    onClick={() => setSelectedCategory('All')}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                      selectedCategory === 'All'
                        ? 'bg-[#003B8E] text-white font-semibold'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>All Services</span>
                    <span className="font-mono tabular-nums opacity-80">
                      ({categoryCounts.All ?? 0})
                    </span>
                  </button>
                </li>
                {SERVICE_CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <li key={cat}>
                      <button
                        type="button"
                        data-testid={`filter-cat-${cat}`}
                        onClick={() => setSelectedCategory(cat)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#003B8E] text-white font-semibold'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{cat}</span>
                        <span className="font-mono tabular-nums opacity-80 shrink-0">
                          ({categoryCounts[cat] ?? 0})
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Filter by Price (ETB) Widget */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <h2 className="text-xs font-semibold text-slate-700">Filter by Price (ETB)</h2>
              <div className="space-y-1.5 text-xs">
                {PRICE_RANGES.map((range) => (
                  <label
                    key={range.id}
                    className="flex items-center gap-2 py-1 text-slate-700 cursor-pointer"
                  >
                    <input
                      type="radio"
                      name="woo-price-range"
                      checked={priceRangeId === range.id}
                      onChange={() => setPriceRangeId(range.id)}
                      className="accent-[#003B8E]"
                    />
                    <span className="tabular-nums">{range.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Stock Status Widget */}
            <div className="pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="accent-[#003B8E]"
                />
                <span>Open sprint slots in stock only</span>
              </label>
            </div>
          </aside>

          {/* Right Product Grid + Archive Ordering Header */}
          <div className="lg:col-span-9 space-y-5">
            {/* Service Type Quick-Filter Bar */}
            <div className="max-w-full overflow-x-auto pb-1">
              <div
                role="tablist"
                aria-label="Filter by service type"
                className="inline-flex items-center gap-1.5 p-1 bg-slate-200/70 rounded-xl whitespace-nowrap"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedServiceType === 'All'}
                  onClick={() => setSelectedServiceType('All')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedServiceType === 'All'
                      ? 'bg-[#003B8E] text-white shadow-sm'
                      : 'text-slate-600 hover:text-[#003B8E]'
                  }`}
                >
                  All Service Types ({products.length})
                </button>
                {SERVICE_TYPES.map((st) => {
                  const active = selectedServiceType === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedServiceType(st)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#003B8E] text-white shadow-sm'
                          : 'text-slate-600 hover:text-[#003B8E]'
                      }`}
                    >
                      {WOO_SERVICE_TYPE_META[st].label} ({serviceTypeCounts[st] ?? 0})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* WooCommerce Archive Toolbar */}
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-xs text-slate-500">
                  Home <span aria-hidden="true">/</span> Shop
                  {selectedServiceType !== 'All'
                    ? ` / ${WOO_SERVICE_TYPE_META[selectedServiceType].label}`
                    : ''}
                  {selectedCategory !== 'All' ? ` / ${selectedCategory}` : ''}
                </p>
                <p
                  data-testid="woo-result-count"
                  className="text-xs sm:text-sm font-medium text-slate-800 tabular-nums"
                >
                  Showing {filteredProducts.length} of {products.length} engineering services
                </p>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="woo-orderby" className="text-xs text-slate-500 whitespace-nowrap">
                  Sort by:
                </label>
                <select
                  id="woo-orderby"
                  data-testid="woo-orderby-select"
                  value={orderby}
                  onChange={(e) => setOrderby(e.target.value as WooSortOption)}
                  className="min-h-[36px] px-3 py-1.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                >
                  <option value="menu_order">Default sorting</option>
                  <option value="price">Sort by price: low to high</option>
                  <option value="price-desc">Sort by price: high to low</option>
                  <option value="availability">Sort by available slots</option>
                  <option value="sku">Sort by SKU</option>
                </select>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden h-[390px] animate-pulse"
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
                <p className="text-base font-semibold text-slate-950">No services matched your filter</p>
                <p className="text-sm text-slate-600">
                  Clear filters or select All Services to view our full ETB service catalog.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-[#003B8E] rounded-lg hover:bg-[#002B6B] transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    isBusy={actionBusyId === product.id}
                    canMessageAdmin={!isAdmin}
                    onAddToBag={onAddToBag}
                    onOpenBag={onOpenBag}
                    onInspect={onInspectProduct}
                    onMessageAdmin={onMessageAdmin}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

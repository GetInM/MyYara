import { useEffect, useState } from 'react';
import { ArrowLeft, MessageSquare, Minus, Plus, ShieldCheck, ShoppingCart } from 'lucide-react';
import { formatCurrency, WOO_SERVICE_TYPE_META } from '../lib/inventory';
import type { ProductPublicView } from '../lib/types';
import { ProductCard } from './ProductCard';
import { ProductMedia } from './ProductMedia';

interface SingleProductViewProps {
  product: ProductPublicView;
  allProducts: ProductPublicView[];
  actionBusyId: string | null;
  canMessageAdmin: boolean;
  onBackToShop: () => void;
  onReserve: (productId: string, qty: number) => Promise<{ ok: boolean; message?: string }>;
  onOpenBag: () => void;
  onInspectProduct: (product: ProductPublicView) => void;
  onMessageAdmin: (product: ProductPublicView) => void;
}

export function SingleProductView({
  product,
  allProducts,
  actionBusyId,
  canMessageAdmin,
  onBackToShop,
  onReserve,
  onOpenBag,
  onInspectProduct,
  onMessageAdmin,
}: SingleProductViewProps) {
  const [addQty, setAddQty] = useState(1);
  const [activeTab, setActiveTab] = useState<'description' | 'specs' | 'delivery'>('description');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setAddQty(1);
    setActiveTab('description');
    setErrorMsg(null);
  }, [product.id]);

  const maxAddable = product.availableStock;
  const clampedQty = Math.min(Math.max(1, addQty), Math.max(1, maxAddable));
  const isBusy = actionBusyId === product.id;
  const hasSale =
    typeof product.regularPriceCents === 'number' &&
    product.regularPriceCents > product.priceCents;

  const related = allProducts
    .filter((p) => p.id !== product.id)
    .sort((a, b) => {
      const aMatch = a.category === product.category ? 0 : 1;
      const bMatch = b.category === product.category ? 0 : 1;
      return aMatch - bMatch;
    })
    .slice(0, 3);

  const handleAddToCart = async () => {
    setErrorMsg(null);
    const res = await onReserve(product.id, product.myReservedQty + clampedQty);
    if (!res.ok) {
      setErrorMsg(res.message || 'Unable to add slot to cart.');
      return;
    }
    onOpenBag();
  };

  return (
    <div data-testid={`single-product-${product.id}`} className="max-w-[1280px] mx-auto px-6 py-8 sm:py-10 space-y-10">
      {/* WooCommerce Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onBackToShop}
            className="hover:text-[#003B8E] hover:underline cursor-pointer"
          >
            Shop
          </button>
          <span aria-hidden="true">/</span>
          <span>{product.category}</span>
          <span aria-hidden="true">/</span>
          <span className="text-slate-900 font-medium">{product.name}</span>
        </nav>

        <button
          type="button"
          onClick={onBackToShop}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B8E] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Shop</span>
        </button>
      </div>

      {/* Main 2-Column Single Product Showcase */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-xl overflow-hidden border border-slate-200">
            <ProductMedia imageUrl={product.imageUrl} name={product.name} sku={product.sku} />
          </div>
          <p className="text-xs text-slate-500 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#003B8E] shrink-0" aria-hidden="true" />
            <span>
              Backed by Yara Technologies 30-day warranty &amp; direct developer collaboration with Abdulaziz Alemu.
            </span>
          </p>
        </div>

        <div className="lg:col-span-6 space-y-5">
          <div className="space-y-2 border-b border-slate-100 pb-4">
            <p className="text-xs font-semibold text-[#C2410C]">
              {WOO_SERVICE_TYPE_META[product.serviceType]?.shortLabel ?? 'Service'} · {product.category} · {product.edition}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#002B6B] leading-tight text-balance">
              {product.name}
            </h1>
            <div className="flex items-baseline gap-3 pt-1">
              <span className="font-mono tabular-nums text-2xl font-bold text-slate-950">
                {formatCurrency(product.priceCents)}
              </span>
              {hasSale && (
                <span className="font-mono tabular-nums text-sm text-slate-400 line-through">
                  {formatCurrency(product.regularPriceCents!)}
                </span>
              )}
            </div>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">{product.tagline}</p>

          {/* WooCommerce Stock Availability Block */}
          <div className="bg-[#f8f9fa] border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Availability status</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  product.availableStock === 0
                    ? 'text-red-700'
                    : product.availableStock <= 2
                    ? 'text-[#C2410C]'
                    : 'text-emerald-700'
                }`}
              >
                {product.availableStock > 0
                  ? `${product.availableStock} sprint slots in stock`
                  : 'Out of stock'}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Active cart holds across sessions</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {product.reservedStock} held
              </span>
            </div>
            {product.myReservedQty > 0 && (
              <p className="text-[#003B8E] font-semibold pt-1 border-t border-slate-200 tabular-nums">
                In your cart: {product.myReservedQty} slot{product.myReservedQty === 1 ? '' : 's'}
              </p>
            )}
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {errorMsg}
            </p>
          )}

          {/* Contiguous Add to Cart & Message Admin Actions */}
          <div className="space-y-3">
            {maxAddable > 0 ? (
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white">
                  <button
                    type="button"
                    onClick={() => setAddQty((q) => Math.max(1, q - 1))}
                    disabled={clampedQty <= 1}
                    aria-label="Decrease quantity"
                    className="w-10 h-11 flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-l-lg cursor-pointer disabled:opacity-40"
                  >
                    <Minus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span className="w-11 text-center font-mono tabular-nums text-sm font-semibold text-slate-950">
                    {clampedQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAddQty((q) => Math.min(maxAddable, q + 1))}
                    disabled={clampedQty >= maxAddable}
                    aria-label="Increase quantity"
                    className="w-10 h-11 flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-r-lg cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="pdp-add-to-cart"
                  disabled={isBusy}
                  onClick={handleAddToCart}
                  className="flex-1 min-w-[200px] min-h-[44px] px-5 py-2.5 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  <ShoppingCart className="w-4 h-4 text-orange-300" aria-hidden="true" />
                  <span>
                    {isBusy
                      ? 'Adding to Cart...'
                      : `Add to cart — ${formatCurrency(product.priceCents * clampedQty)}`}
                  </span>
                </button>
              </div>
            ) : product.myReservedQty > 0 ? (
              <button
                type="button"
                onClick={onOpenBag}
                className="w-full min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer"
              >
                View Cart ({product.myReservedQty} Reserved)
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="w-full min-h-[44px] px-5 py-2.5 text-sm font-semibold text-slate-400 bg-slate-100 rounded-lg cursor-not-allowed"
              >
                Out of Stock
              </button>
            )}

            {canMessageAdmin && (
              <button
                type="button"
                data-testid="pdp-message-admin"
                onClick={() => onMessageAdmin(product)}
                className="w-full min-h-[42px] px-4 py-2 inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-medium text-[#C2410C] bg-orange-50/80 border border-orange-200 hover:bg-orange-100 rounded-lg transition-colors cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                <span>Message admin about this service</span>
              </button>
            )}
          </div>

          {/* Unboxed Product Metadata Strip */}
          <dl className="pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
            <div className="flex gap-2">
              <dt className="font-semibold text-slate-700">SKU:</dt>
              <dd className="font-mono">{product.sku}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-semibold text-slate-700">Category:</dt>
              <dd>{product.category}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-semibold text-slate-700">Service Model:</dt>
              <dd>{WOO_SERVICE_TYPE_META[product.serviceType]?.label ?? 'Engineering Service'}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-semibold text-slate-700">Delivery Window:</dt>
              <dd>{product.leadTime}</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* WooCommerce Product Tabs: Description / Additional Info / Delivery & SLA */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div role="tablist" aria-label="Product details tabs" className="border-b border-slate-200 bg-[#f8f9fa] px-6 flex flex-wrap gap-6">
          {(
            [
              ['description', 'Description'],
              ['specs', 'Additional information'],
              ['delivery', 'Delivery & SLA'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`py-3.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === id
                  ? 'border-[#003B8E] text-[#002B6B]'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-6 sm:p-8 text-sm text-slate-700 leading-relaxed">
          {activeTab === 'description' && (
            <div className="max-w-3xl space-y-3">
              <h2 className="text-lg font-bold text-[#002B6B]">Engineering Scope &amp; Deliverables</h2>
              <p>{product.description}</p>
            </div>
          )}

          {activeTab === 'specs' && (
            <table className="w-full max-w-2xl text-left border-collapse border border-slate-200">
              <tbody>
                {product.specs.map((spec) => (
                  <tr key={spec.label} className="border-b border-slate-200 last:border-b-0">
                    <th className="py-3 px-4 bg-[#f8f9fa] text-xs font-semibold text-slate-700 w-44">
                      {spec.label}
                    </th>
                    <td className="py-3 px-4 text-sm text-slate-800">{spec.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'delivery' && (
            <div className="max-w-3xl space-y-3">
              <h2 className="text-lg font-bold text-[#002B6B]">Sprint Booking &amp; Fulfillment Policy</h2>
              <p>
                Adding this service holds an engineering sprint slot for 10 minutes so another client cannot book the same capacity window during checkout. Once payment completes, the order starts in <strong>Processing</strong> status and moves to <strong>Completed</strong> with downloadable deliverables inside My Account → Downloads.
              </p>
              <p className="text-xs text-slate-500">
                Direct lead contact: Abdulaziz Alemu · abdulazizalemu0@gmail.com · +251902452700
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-[#002B6B]">Related Engineering Services</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {related.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                isBusy={actionBusyId === item.id}
                canMessageAdmin={canMessageAdmin}
                onAddToBag={(p) => void onReserve(p.id, p.myReservedQty + 1)}
                onOpenBag={onOpenBag}
                onInspect={onInspectProduct}
                onMessageAdmin={onMessageAdmin}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

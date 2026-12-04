import { useState } from 'react';
import { ArrowLeft, Clock, Minus, Plus, ShoppingCart, Tag, Trash2 } from 'lucide-react';
import { formatCurrency } from '../lib/inventory';
import type { CartLineItem, CartTotals } from '../lib/types';

interface CartPageViewProps {
  items: CartLineItem[];
  totals: CartTotals | null;
  remainingHoldSeconds: number;
  actionBusyId: string | null;
  onUpdateQty: (productId: string, nextQty: number) => Promise<{ ok: boolean; message?: string }>;
  onApplyCoupon: (code: string) => Promise<{ ok: boolean; message: string }>;
  onRemoveCoupon: () => Promise<void>;
  onClearCart: () => Promise<void>;
  onProceedToCheckout: () => void;
  onBackToShop: () => void;
}

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CartPageView({
  items,
  totals,
  remainingHoldSeconds,
  actionBusyId,
  onUpdateQty,
  onApplyCoupon,
  onRemoveCoupon,
  onClearCart,
  onProceedToCheckout,
  onBackToShop,
}: CartPageViewProps) {
  const [couponCode, setCouponCode] = useState('');
  const [couponFeedback, setCouponFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleCouponSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponFeedback(null);
    const res = await onApplyCoupon(couponCode);
    setCouponFeedback({ ok: res.ok, text: res.message });
    if (res.ok) setCouponCode('');
  };

  return (
    <div data-testid="woo-cart-page" className="max-w-[1280px] mx-auto px-6 py-8 sm:py-10 space-y-6">
      {/* Breadcrumb & Page Title */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={onBackToShop}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B8E] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Continue shopping</span>
        </button>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-bold text-[#002B6B]">Cart</h1>
          {items.length > 0 && (
            <p className="inline-flex items-center gap-1.5 text-xs text-slate-600 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
              <span>
                Sprint slot reservation held for{' '}
                <strong className="font-mono font-semibold text-[#003B8E]">
                  {formatCountdown(remainingHoldSeconds)}
                </strong>
              </span>
            </p>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-slate-100 flex items-center justify-center text-slate-500">
            <ShoppingCart className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-950">Your cart is currently empty.</h2>
            <p className="text-sm text-slate-600">
              Explore our custom software, browser extension, and API services priced in ETB.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToShop}
            className="min-h-[42px] px-5 py-2 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer"
          >
            Return to Shop
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* Left 8 Columns: Line Items Table + Coupon Form */}
          <div className="lg:col-span-8 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#f8f9fa] border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3.5 px-4">Service Product</th>
                    <th className="py-3.5 px-4">Price</th>
                    <th className="py-3.5 px-4">Quantity</th>
                    <th className="py-3.5 px-4 text-right">Subtotal</th>
                    <th className="py-3.5 px-4 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {items.map((item) => {
                    const busy = actionBusyId === item.productId;
                    const atCap = item.availableAfterCurrent === 0;
                    return (
                      <tr key={item.productId} className="hover:bg-slate-50/60">
                        <td className="py-4 px-4">
                          <p className="font-semibold text-slate-950">{item.name}</p>
                          <p className="text-xs font-mono text-slate-500">
                            {item.sku} · {item.category}
                          </p>
                        </td>
                        <td className="py-4 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatCurrency(item.priceCents)}
                        </td>
                        <td className="py-4 px-4">
                          <div className="inline-flex items-center border border-slate-200 rounded-lg bg-white">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void onUpdateQty(item.productId, item.qty - 1)}
                              aria-label={`Decrease quantity for ${item.name}`}
                              className="w-8 h-8 flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-l-lg cursor-pointer disabled:opacity-40"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <span className="w-8 text-center font-mono tabular-nums text-xs font-semibold">
                              {item.qty}
                            </span>
                            <button
                              type="button"
                              disabled={busy || atCap}
                              onClick={() => void onUpdateQty(item.productId, item.qty + 1)}
                              aria-label={`Increase quantity for ${item.name}`}
                              className="w-8 h-8 flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-r-lg cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                        <td className="py-4 px-4 text-right font-mono tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                          {formatCurrency(item.lineTotalCents)}
                        </td>
                        <td className="py-4 px-4 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onUpdateQty(item.productId, 0)}
                            aria-label={`Remove ${item.name}`}
                            className="p-2 text-slate-400 hover:text-red-700 rounded-lg hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Coupon Bar */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <form onSubmit={handleCouponSubmit} className="flex flex-wrap items-center gap-2.5 flex-1">
                <label htmlFor="woo-coupon-input" className="sr-only">
                  Coupon code
                </label>
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Tag
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="woo-coupon-input"
                    data-testid="woo-coupon-input"
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    placeholder="Coupon code (try YARA10)"
                    className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="woo-apply-coupon-btn"
                  disabled={actionBusyId === 'coupon'}
                  className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-[#003B8E] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Apply coupon
                </button>
              </form>

              <button
                type="button"
                onClick={() => void onClearCart()}
                className="text-xs font-medium text-slate-500 hover:text-red-700 underline underline-offset-2 cursor-pointer"
              >
                Empty cart
              </button>

              {couponFeedback && (
                <p
                  className={`w-full text-xs font-medium ${
                    couponFeedback.ok ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {couponFeedback.text}
                </p>
              )}
            </div>
          </div>

          {/* Right 4 Columns: Cart Totals */}
          {totals && (
            <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <h2 className="text-lg font-bold text-[#002B6B] pb-3 border-b border-slate-100">
                Cart totals
              </h2>

              <dl className="space-y-3 text-sm">
                <div className="flex justify-between text-slate-600">
                  <dt>Subtotal</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {formatCurrency(totals.subtotalCents)}
                  </dd>
                </div>

                {totals.discountCents > 0 && totals.couponCode && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <dt className="flex items-center gap-2">
                      <span>Coupon: {totals.couponCode}</span>
                      <button
                        type="button"
                        onClick={() => void onRemoveCoupon()}
                        className="text-[11px] underline cursor-pointer"
                      >
                        [Remove]
                      </button>
                    </dt>
                    <dd className="font-mono tabular-nums font-semibold">
                      -{formatCurrency(totals.discountCents)}
                    </dd>
                  </div>
                )}

                <div className="flex justify-between text-slate-600">
                  <dt>Onboarding &amp; Setup</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {totals.shippingCents === 0 ? 'Complimentary' : formatCurrency(totals.shippingCents)}
                  </dd>
                </div>

                <div className="flex justify-between text-slate-600">
                  <dt>Estimated VAT (15%)</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {formatCurrency(totals.taxCents)}
                  </dd>
                </div>

                <div className="flex justify-between pt-3 border-t border-slate-200 text-base font-bold text-slate-950">
                  <dt>Total (ETB)</dt>
                  <dd data-testid="woo-cart-page-total" className="font-mono tabular-nums text-[#002B6B]">
                    {formatCurrency(totals.totalCents)}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                data-testid="proceed-to-checkout-btn"
                onClick={onProceedToCheckout}
                className="w-full min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer"
              >
                Proceed to checkout
              </button>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

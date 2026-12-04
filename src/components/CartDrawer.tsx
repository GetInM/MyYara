import { useEffect, useState } from 'react';
import { Clock, Minus, Plus, ShieldCheck, ShoppingCart, Trash2, X } from 'lucide-react';
import { formatCurrency } from '../lib/inventory';
import type { CartLineItem, CartTotals } from '../lib/types';

interface CartDrawerProps {
  isOpen: boolean;
  items: CartLineItem[];
  totals: CartTotals | null;
  remainingHoldSeconds: number;
  actionBusyId: string | null;
  onClose: () => void;
  onUpdateQty: (productId: string, nextQty: number) => Promise<{ ok: boolean; message?: string }>;
  onClearCart: () => Promise<void>;
  onViewCartPage: () => void;
  onProceedToCheckout: () => void;
}

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CartDrawer({
  isOpen,
  items,
  totals,
  remainingHoldSeconds,
  actionBusyId,
  onClose,
  onUpdateQty,
  onClearCart,
  onViewCartPage,
  onProceedToCheckout,
}: CartDrawerProps) {
  const [cartWarning, setCartWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setCartWarning(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleStep = async (productId: string, nextQty: number) => {
    setCartWarning(null);
    const res = await onUpdateQty(productId, nextQty);
    if (!res.ok && res.message) {
      setCartWarning(res.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-zinc-950/40 backdrop-blur-[2px]"
        aria-hidden="true"
        onClick={onClose}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Shopping Cart"
        className="relative z-10 w-full max-w-md bg-white h-full border-l border-zinc-200 shadow-2xl flex flex-col"
      >
        <div className="px-6 py-5 border-b border-zinc-200 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#002B6B]">Cart</h2>
            {items.length > 0 && (
              <p className="inline-flex items-center gap-1.5 text-xs text-slate-600 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
                <span>
                  Slot reservation held for{' '}
                  <strong className="font-mono font-semibold text-[#003B8E]">
                    {formatCountdown(remainingHoldSeconds)}
                  </strong>
                </span>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart drawer"
            className="w-10 h-10 flex items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {cartWarning && (
            <div
              role="alert"
              className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5"
            >
              {cartWarning}
            </div>
          )}

          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-4">
              <div className="w-12 h-12 rounded-xl bg-zinc-100 flex items-center justify-center text-zinc-500">
                <ShoppingCart className="w-6 h-6 stroke-[1.5]" aria-hidden="true" />
              </div>
              <div className="space-y-1 max-w-xs">
                <p className="text-base font-semibold text-zinc-950">Your cart is currently empty</p>
                <p className="text-sm text-zinc-600">
                  Adding a service reserves an engineering sprint slot for 10 minutes.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-5 py-2 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer"
              >
                Return to Shop
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {items.map((item) => {
                const busy = actionBusyId === item.productId;
                const atStockCap = item.availableAfterCurrent === 0;

                return (
                  <li key={item.productId} data-testid={`cart-item-${item.productId}`} className="py-4 first:pt-0 space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <p className="text-xs font-mono text-zinc-500">{item.sku}</p>
                        <h3 className="text-sm font-semibold text-zinc-950 truncate">{item.name}</h3>
                        <p className="text-xs text-zinc-500 tabular-nums">
                          {formatCurrency(item.priceCents)} × {item.qty}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-zinc-950 shrink-0">
                        {formatCurrency(item.lineTotalCents)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <div className="inline-flex items-center border border-zinc-200 rounded-lg bg-white">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStep(item.productId, item.qty - 1)}
                            aria-label={`Decrease quantity for ${item.name}`}
                            className="w-9 h-9 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 rounded-l-lg cursor-pointer disabled:opacity-40"
                          >
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <span
                            data-testid={`cart-qty-${item.productId}`}
                            className="w-9 text-center font-mono tabular-nums text-sm font-medium text-zinc-950"
                          >
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            disabled={busy || atStockCap}
                            onClick={() => handleStep(item.productId, item.qty + 1)}
                            aria-label={`Increase quantity for ${item.name}`}
                            className="w-9 h-9 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 rounded-r-lg cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <span className="text-xs text-zinc-500 tabular-nums">
                          {atStockCap ? 'Max slots held' : `${item.availableAfterCurrent} more open`}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStep(item.productId, 0)}
                        aria-label={`Remove ${item.name} from cart`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-red-700 px-2 py-1.5 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {items.length > 0 && totals && (
          <div className="border-t border-zinc-200 bg-[#f8f9fa] px-6 py-5 space-y-4">
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between text-zinc-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums text-zinc-900">
                  {formatCurrency(totals.subtotalCents)}
                </span>
              </div>
              {totals.discountCents > 0 && (
                <div className="flex items-center justify-between text-emerald-700 font-medium">
                  <span>Coupon ({totals.couponCode})</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrency(totals.discountCents)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-zinc-600">
                <span>Onboarding &amp; Setup</span>
                <span className="font-mono tabular-nums text-zinc-900">
                  {totals.shippingCents === 0 ? 'Complimentary' : formatCurrency(totals.shippingCents)}
                </span>
              </div>
              <div className="flex items-center justify-between text-zinc-600">
                <span>Estimated VAT (15%)</span>
                <span className="font-mono tabular-nums text-zinc-900">
                  {formatCurrency(totals.taxCents)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-zinc-200 text-base font-semibold text-zinc-950">
                <span>Total (ETB)</span>
                <span data-testid="cart-total" className="font-mono tabular-nums">
                  {formatCurrency(totals.totalCents)}
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="drawer-view-cart-btn"
                  onClick={() => {
                    onClose();
                    onViewCartPage();
                  }}
                  className="min-h-[42px] px-4 py-2 text-sm font-medium text-[#003B8E] bg-white border border-slate-300 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                >
                  View Cart
                </button>
                <button
                  type="button"
                  data-testid="drawer-checkout-btn"
                  onClick={onProceedToCheckout}
                  className="min-h-[42px] px-4 py-2 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer"
                >
                  Checkout
                </button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                  <span>Tokenized WooCommerce Store API</span>
                </span>
                <button
                  type="button"
                  onClick={onClearCart}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-900 underline underline-offset-2 cursor-pointer"
                >
                  Empty cart
                </button>
              </div>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

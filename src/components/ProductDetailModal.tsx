import { useEffect, useState } from 'react';
import { MessageSquare, Minus, Plus, X } from 'lucide-react';
import { formatCurrency } from '../lib/inventory';
import type { ProductPublicView } from '../lib/types';
import { ProductMedia } from './ProductMedia';

interface ProductDetailModalProps {
  product: ProductPublicView | null;
  isBusy: boolean;
  canMessageAdmin?: boolean;
  onClose: () => void;
  onReserve: (productId: string, desiredTotalQty: number) => Promise<{ ok: boolean; message?: string }>;
  onOpenBag: () => void;
  onMessageAdmin: (product: ProductPublicView) => void;
}

export function ProductDetailModal({
  product,
  isBusy,
  canMessageAdmin = true,
  onClose,
  onReserve,
  onOpenBag,
  onMessageAdmin,
}: ProductDetailModalProps) {
  const [addQty, setAddQty] = useState(1);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setAddQty(1);
    setLocalError(null);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const maxAddable = product.availableStock;
  const clampedQty = Math.min(Math.max(1, addQty), Math.max(1, maxAddable));

  const handleConfirm = async () => {
    setLocalError(null);
    const targetTotalQty = product.myReservedQty + clampedQty;
    const outcome = await onReserve(product.id, targetTotalQty);
    if (!outcome.ok) {
      setLocalError(outcome.message || 'Unable to reserve requested quantity.');
      return;
    }
    onClose();
    onOpenBag();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-[2px] p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`${product.name} details`}
    >
      <div className="relative w-full max-w-4xl bg-white border border-zinc-200 rounded-2xl shadow-xl overflow-hidden my-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute top-4 right-4 z-10 w-10 h-10 flex items-center justify-center rounded-lg bg-white/90 border border-zinc-200 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC]"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left column: Image & Specifications */}
          <div className="lg:col-span-7 bg-[#f8f9fa] p-6 sm:p-8 flex flex-col justify-between gap-6 border-b lg:border-b-0 lg:border-r border-zinc-200">
            <div className="rounded-xl overflow-hidden border border-zinc-200 bg-white">
              <ProductMedia imageUrl={product.imageUrl} name={product.name} sku={product.sku} />
            </div>

            <div>
              <h4 className="text-xs font-semibold text-zinc-500 tracking-wide mb-3">
                Service Deliverables &amp; Turnaround
              </h4>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 border-t border-zinc-200 pt-3">
                {product.specs.map((spec) => (
                  <div key={spec.label} className="space-y-0.5">
                    <dt className="text-xs text-zinc-500">{spec.label}</dt>
                    <dd className="text-sm font-medium text-zinc-900 tabular-nums">{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          {/* Right column: Contiguous Booking Module */}
          <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <span>{product.category}</span>
                <span aria-hidden="true">·</span>
                <span>{product.edition}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{product.sku}</span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-2xl font-bold text-zinc-950 leading-tight text-balance">
                  {product.name}
                </h2>
                <p className="font-mono tabular-nums text-xl font-semibold text-zinc-950">
                  {formatCurrency(product.priceCents)}
                </p>
              </div>

              <p className="text-sm text-zinc-600 leading-relaxed">{product.description}</p>

              {/* Real-time capacity breakdown */}
              <div className="border border-zinc-200 rounded-xl p-4 bg-[#f8f9fa] space-y-2.5">
                <div className="flex items-center justify-between text-xs text-zinc-600">
                  <span>Total sprint slots</span>
                  <span className="font-mono tabular-nums font-medium text-zinc-900">
                    {product.totalStock}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-zinc-600">
                  <span>Held in active booking bags</span>
                  <span className="font-mono tabular-nums font-medium text-zinc-900">
                    {product.reservedStock}
                  </span>
                </div>
                <div className="border-t border-zinc-200 pt-2 flex items-center justify-between text-sm">
                  <span className="font-medium text-zinc-900">Available to book</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      product.availableStock === 0
                        ? 'text-red-700'
                        : product.availableStock <= 2
                        ? 'text-[#C2410C]'
                        : 'text-[#003B8E]'
                    }`}
                  >
                    {product.availableStock}
                  </span>
                </div>
                {product.myReservedQty > 0 && (
                  <p className="text-xs text-[#003B8E] font-medium pt-0.5 tabular-nums">
                    You currently hold {product.myReservedQty} sprint slot{product.myReservedQty === 1 ? '' : 's'} in your bag.
                  </p>
                )}
              </div>

              {localError && (
                <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {localError}
                </p>
              )}
            </div>

            <div className="space-y-3 pt-4 border-t border-zinc-200">
              {maxAddable > 0 ? (
                <>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-zinc-700">Sprint Slots</span>
                    <div className="inline-flex items-center border border-zinc-200 rounded-lg bg-white">
                      <button
                        type="button"
                        onClick={() => setAddQty((q) => Math.max(1, q - 1))}
                        disabled={clampedQty <= 1}
                        aria-label="Decrease slots"
                        className="w-10 h-10 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed rounded-l-lg"
                      >
                        <Minus className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <span className="w-10 text-center font-mono tabular-nums text-sm font-medium text-zinc-950">
                        {clampedQty}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAddQty((q) => Math.min(maxAddable, q + 1))}
                        disabled={clampedQty >= maxAddable}
                        aria-label="Increase slots"
                        className="w-10 h-10 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed rounded-r-lg"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleConfirm}
                    className="w-full min-h-[44px] px-5 py-2.5 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] focus-visible:ring-offset-2"
                  >
                    {isBusy
                      ? 'Reserving Slot...'
                      : `Reserve Service Slot — ${formatCurrency(product.priceCents * clampedQty)}`}
                  </button>
                </>
              ) : product.myReservedQty > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBag();
                  }}
                  className="w-full min-h-[44px] px-5 py-2.5 text-sm font-medium text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] focus-visible:ring-offset-2"
                >
                  Open Booking Bag ({product.myReservedQty} Reserved)
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="w-full min-h-[44px] px-5 py-2.5 text-sm font-medium text-zinc-400 bg-zinc-100 rounded-lg cursor-not-allowed"
                >
                  Sprint Capacity Full
                </button>
              )}

              {canMessageAdmin && (
                <button
                  type="button"
                  data-testid="modal-message-admin"
                  onClick={() => {
                    onClose();
                    onMessageAdmin(product);
                  }}
                  className="w-full min-h-[40px] px-4 py-2 inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-medium text-[#C2410C] bg-orange-50/80 border border-orange-200 hover:bg-orange-100 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC]"
                >
                  <MessageSquare className="w-4 h-4" aria-hidden="true" />
                  <span>Message admin about this service</span>
                </button>
              )}

              <p className="text-xs text-zinc-500 text-center">{product.leadTime} · 10-minute slot lock on add</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

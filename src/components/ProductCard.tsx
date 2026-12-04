import { MessageSquare } from 'lucide-react';
import { formatCurrency } from '../lib/inventory';
import type { ProductPublicView } from '../lib/types';
import { ProductMedia } from './ProductMedia';

interface ProductCardProps {
  product: ProductPublicView;
  isBusy: boolean;
  onAddToBag: (product: ProductPublicView) => void;
  onOpenBag: () => void;
  onInspect: (product: ProductPublicView) => void;
  onMessageAdmin: (product: ProductPublicView) => void;
}

export function ProductCard({
  product,
  isBusy,
  onAddToBag,
  onOpenBag,
  onInspect,
  onMessageAdmin,
}: ProductCardProps) {
  const { availableStock, reservedStock, myReservedQty } = product;

  let stockLabel = `${availableStock} sprint slots available`;
  let stockTone = 'text-slate-600';

  if (availableStock === 0 && myReservedQty > 0) {
    stockLabel = `All remaining slots held in your bag (${myReservedQty})`;
    stockTone = 'text-[#C2410C] font-medium';
  } else if (availableStock === 0) {
    stockLabel = reservedStock > 0 ? `Capacity full · ${reservedStock} held in bags` : 'Sprint capacity full';
    stockTone = 'text-red-700 font-medium';
  } else if (availableStock <= 2) {
    stockLabel =
      reservedStock > 0
        ? `Only ${availableStock} slot${availableStock === 1 ? '' : 's'} left · ${reservedStock} held`
        : `Only ${availableStock} slot${availableStock === 1 ? '' : 's'} left`;
    stockTone = 'text-[#C2410C] font-medium';
  } else if (reservedStock > 0) {
    stockLabel = `${availableStock} slots available · ${reservedStock} held`;
  }

  const isSoldOutForUser = availableStock === 0 && myReservedQty === 0;
  const atUserCap = availableStock === 0 && myReservedQty > 0;

  return (
    <article
      data-testid={`product-card-${product.id}`}
      className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
    >
      <button
        type="button"
        onClick={() => onInspect(product)}
        aria-label={`Inspect ${product.name}`}
        className="w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0066CC]"
      >
        <ProductMedia imageUrl={product.imageUrl} name={product.name} sku={product.sku} />
      </button>

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
            <span className="truncate">{product.category}</span>
            <span aria-hidden="true" className="shrink-0">·</span>
            <span className="whitespace-nowrap shrink-0">{product.edition}</span>
            <span aria-hidden="true" className="shrink-0">·</span>
            <span className="font-mono whitespace-nowrap shrink-0">{product.sku}</span>
          </div>

          <div className="flex items-baseline justify-between gap-4">
            <h3 className="text-base font-semibold text-slate-950 leading-snug">
              <button
                type="button"
                onClick={() => onInspect(product)}
                className="text-left hover:text-[#003B8E] hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] rounded-sm"
              >
                {product.name}
              </button>
            </h3>
            <span className="font-mono tabular-nums text-[15px] font-medium text-slate-950 shrink-0">
              {formatCurrency(product.priceCents)}
            </span>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">{product.tagline}</p>
        </div>

        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <p data-testid={`stock-status-${product.id}`} className={`text-xs tabular-nums ${stockTone}`}>
            {stockLabel}
          </p>

          <div className="flex items-center gap-2">
            {atUserCap ? (
              <button
                type="button"
                onClick={onOpenBag}
                className="flex-1 min-h-[40px] px-3 py-2 text-xs sm:text-sm font-medium rounded-lg bg-[#C2410C] text-white hover:bg-[#9A3412] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] focus-visible:ring-offset-2"
              >
                View in Bag ({myReservedQty})
              </button>
            ) : (
              <button
                type="button"
                disabled={isSoldOutForUser || isBusy}
                onClick={() => onAddToBag(product)}
                aria-label={`Book ${product.name}`}
                className={`flex-1 min-h-[40px] px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] focus-visible:ring-offset-2 ${
                  isSoldOutForUser
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    : 'bg-[#003B8E] text-white hover:bg-[#002B6B] cursor-pointer disabled:opacity-60'
                }`}
              >
                {isBusy
                  ? 'Reserving...'
                  : isSoldOutForUser
                  ? 'Capacity Full'
                  : myReservedQty > 0
                  ? `Add Slot (${myReservedQty})`
                  : 'Book Service'}
              </button>
            )}

            <button
              type="button"
              onClick={() => onInspect(product)}
              aria-label={`View scope and deliverables for ${product.name}`}
              className="min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-blue-50 hover:text-[#003B8E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC]"
            >
              Scope
            </button>
          </div>

          <button
            type="button"
            data-testid={`message-admin-${product.id}`}
            onClick={() => onMessageAdmin(product)}
            aria-label={`Message admin about ${product.name}`}
            className="w-full min-h-[38px] px-3 py-1.5 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#C2410C] bg-orange-50/80 border border-orange-200 hover:bg-orange-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC]"
          >
            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Message admin</span>
          </button>
        </div>
      </div>
    </article>
  );
}

import { useEffect } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { formatCurrency } from '../lib/inventory';
import type { OrderRecord, ProductPublicView } from '../lib/types';
import type { RecentOrderActivity } from '../hooks/useStorefront';

interface LedgerModalProps {
  isOpen: boolean;
  activeTab: 'inventory' | 'orders';
  onTabChange: (tab: 'inventory' | 'orders') => void;
  products: ProductPublicView[];
  myOrders: OrderRecord[];
  recentActivity: RecentOrderActivity[];
  streamConnected: boolean;
  isRestocking: boolean;
  canRestock?: boolean;
  onRestock: () => Promise<void>;
  onClose: () => void;
}

export function LedgerModal({
  isOpen,
  activeTab,
  onTabChange,
  products,
  myOrders,
  recentActivity,
  streamConnected,
  isRestocking,
  canRestock = false,
  onRestock,
  onClose,
}: LedgerModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const hasDepletedItems = products.some((p) => p.totalStock < p.initialStock);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/55 backdrop-blur-[2px] p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Inventory Ledger and Orders"
    >
      <div className="w-full max-w-4xl bg-white border border-zinc-200 rounded-2xl shadow-2xl overflow-hidden my-auto">
        {/* Header with tabs */}
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between gap-4 bg-[#f8f9fa]">
          <div className="flex items-center gap-2 bg-slate-200/70 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => onTabChange('inventory')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'inventory'
                  ? 'bg-[#003B8E] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#003B8E]'
              }`}
            >
              Live Capacity Ledger
            </button>
            <button
              type="button"
              onClick={() => onTabChange('orders')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-[#003B8E] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#003B8E]'
              }`}
            >
              My Bookings ({myOrders.length})
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close ledger"
            className="w-9 h-9 flex items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto space-y-6">
          {activeTab === 'inventory' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-lg font-bold text-zinc-950">Authoritative Sprint Capacity Ledger</h3>
                  <p className="text-xs text-zinc-600">
                    {streamConnected
                      ? 'Live server stream connected · Slot holds expire automatically after 10 minutes'
                      : 'Reconnecting to capacity stream...'}
                  </p>
                </div>

                {canRestock && hasDepletedItems && (
                  <button
                    type="button"
                    disabled={isRestocking}
                    onClick={onRestock}
                    className="inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRestocking ? 'animate-spin' : ''}`} aria-hidden="true" />
                    <span>Reset Monthly Capacity</span>
                  </button>
                )}
              </div>

              <div className="border border-zinc-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#f8f9fa] border-b border-zinc-200 text-xs font-medium text-zinc-500">
                      <th className="py-3 px-4">SKU</th>
                      <th className="py-3 px-4">Service</th>
                      <th className="py-3 px-4 text-right">Slots</th>
                      <th className="py-3 px-4 text-right">Held</th>
                      <th className="py-3 px-4 text-right">Open</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 text-sm">
                    {products.map((p) => {
                      let statusText = 'Open';
                      let statusColor = 'text-slate-700';
                      if (p.totalStock === 0) {
                        statusText = 'Capacity Full';
                        statusColor = 'text-red-700 font-medium';
                      } else if (p.availableStock === 0) {
                        statusText = 'Fully Held';
                        statusColor = 'text-[#C2410C] font-medium';
                      } else if (p.availableStock <= 2) {
                        statusText = 'Limited Slots';
                        statusColor = 'text-[#C2410C] font-medium';
                      }

                      return (
                        <tr key={p.id} className="hover:bg-zinc-50/70">
                          <td className="py-3 px-4 font-mono text-xs text-zinc-500 whitespace-nowrap">
                            {p.sku}
                          </td>
                          <td className="py-3 px-4 font-medium text-zinc-950">{p.name}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-700">
                            {p.totalStock}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-700">
                            {p.reservedStock}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-zinc-950">
                            {p.availableStock}
                          </td>
                          <td className={`py-3 px-4 text-xs whitespace-nowrap ${statusColor}`}>
                            {statusText}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {recentActivity.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-zinc-500">Recent Confirmed Bookings</h4>
                  <div className="border border-zinc-200 rounded-xl divide-y divide-zinc-100">
                    {recentActivity.map((act) => (
                      <div
                        key={act.orderId}
                        className="px-4 py-2.5 flex items-center justify-between text-xs text-zinc-600"
                      >
                        <span className="font-mono font-medium text-zinc-900">#{act.orderId}</span>
                        <span className="tabular-nums">
                          {act.itemCount} slot{act.itemCount === 1 ? '' : 's'} booked ·{' '}
                          {formatCurrency(act.totalCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-zinc-950">Confirmed Service Bookings</h3>
                <p className="text-xs text-zinc-600">
                  Verified receipts and permanently allocated engineering sprint slots for this session.
                </p>
              </div>

              {myOrders.length === 0 ? (
                <div className="border border-zinc-200 rounded-xl p-10 text-center space-y-2 bg-[#f8f9fa]">
                  <p className="text-sm font-medium text-zinc-900">No confirmed service bookings yet</p>
                  <p className="text-xs text-zinc-600">
                    Complete checkout from your booking bag to lock in an engineering sprint slot.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {myOrders.map((order) => (
                    <article
                      key={order.orderId}
                      className="border border-zinc-200 rounded-xl p-5 space-y-4 bg-white"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-100">
                        <div>
                          <p className="font-mono text-xs text-zinc-500">
                            Booking #{order.orderId} · {new Date(order.createdAt).toLocaleTimeString()}
                          </p>
                          <p className="text-sm font-semibold text-zinc-950">
                            Confirmed — Sprint Allocated ({order.shipping.city})
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono tabular-nums text-sm font-bold text-zinc-950">
                            {formatCurrency(order.totals.totalCents)}
                          </p>
                          <p className="text-xs text-zinc-500 tabular-nums">
                            {order.payment.brand} •••• {order.payment.last4}
                          </p>
                        </div>
                      </div>

                      <ul className="space-y-1.5 text-sm">
                        {order.items.map((item) => (
                          <li key={item.productId} className="flex justify-between text-zinc-700">
                            <span>
                              <span className="font-mono text-xs text-zinc-500 mr-2">{item.qty}×</span>
                              {item.name}
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatCurrency(item.lineTotalCents)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Lock, ShieldCheck, X } from 'lucide-react';
import { formatCurrency } from '../lib/inventory';
import {
  detectCardBrand,
  formatCardNumberDisplay,
  validateCardInput,
  validateShippingDetails,
} from '../lib/payment';
import type { CartLineItem, CartTotals, OrderRecord, ShippingDetails } from '../lib/types';
import type { CheckoutPayload } from '../hooks/useStorefront';

interface CheckoutModalProps {
  isOpen: boolean;
  items: CartLineItem[];
  totals: CartTotals | null;
  remainingHoldSeconds: number;
  onClose: () => void;
  onSubmitCheckout: (
    payload: CheckoutPayload
  ) => Promise<
    | { ok: true; order: OrderRecord }
    | { ok: false; message: string; fieldErrors?: Record<string, string> }
  >;
  onViewOrders: () => void;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `chk_${crypto.randomUUID()}`;
  }
  return `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function CheckoutModal({
  isOpen,
  items,
  totals,
  remainingHoldSeconds,
  onClose,
  onSubmitCheckout,
  onViewOrders,
}: CheckoutModalProps) {
  const [shipping, setShipping] = useState<ShippingDetails>({
    fullName: '',
    email: '',
    addressLine1: '',
    city: '',
    postalCode: '',
    country: 'Ethiopia',
  });

  const [card, setCard] = useState({
    cardholderName: '',
    cardNumber: '',
    expMonth: '',
    expYear: '',
    cvc: '',
  });

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());

  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setSubmitError(null);
    setConfirmedOrder(null);
    setIdempotencyKey(generateIdempotencyKey());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, submitting]);

  const detectedBrand = useMemo(() => detectCardBrand(card.cardNumber), [card.cardNumber]);

  if (!isOpen) return null;

  const fillDemoVisa = () => {
    setCard({
      cardholderName: shipping.fullName.trim() || 'Elena Vance',
      cardNumber: '4242 4242 4242 4242',
      expMonth: '09',
      expYear: '2029',
      cvc: '412',
    });
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.cardholderName;
      delete next.cardNumber;
      delete next.expiry;
      delete next.cvc;
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const sErrors = validateShippingDetails(shipping);
    const cErrors = validateCardInput(card, new Date());
    const combined = { ...sErrors, ...cErrors };

    if (Object.keys(combined).length > 0) {
      setFieldErrors(combined);
      setSubmitError('Please review the highlighted fields before completing payment.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const result = await onSubmitCheckout({
        shipping,
        card,
        idempotencyKey,
      });

      if (!result.ok) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        setSubmitError(result.message);
        return;
      }

      setConfirmedOrder(result.order);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/55 backdrop-blur-[2px] p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={confirmedOrder ? 'Order Confirmation' : 'Secure Checkout'}
    >
      <div className="relative w-full max-w-5xl bg-white border border-zinc-200 rounded-2xl shadow-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-[#f5f7fa]">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-[#003B8E]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#002B6B]">
              {confirmedOrder ? 'Booking Confirmation' : 'Secure Service Checkout (ETB)'}
            </h2>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close checkout"
            className="w-9 h-9 flex items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {confirmedOrder ? (
          <div data-testid="order-confirmation" className="p-6 sm:p-10 max-w-2xl mx-auto space-y-6">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-mono text-zinc-500">
                  Booking #{confirmedOrder.orderId} · Payment Authorized
                </p>
                <h3 className="text-2xl font-bold text-zinc-950">
                  Booking #{confirmedOrder.orderId} Confirmed — Sprint Slot Allocated
                </h3>
                <p className="text-sm text-zinc-600">
                  A verified engagement receipt and project kickoff brief have been sent to{' '}
                  <span className="font-medium text-zinc-900">{confirmedOrder.shipping.email}</span>.
                  Engineering capacity is now reserved for your team.
                </p>
              </div>
            </div>

            <div className="border border-zinc-200 rounded-xl divide-y divide-zinc-200 bg-[#f8f9fa]">
              <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-zinc-500">Client &amp; Onboarding</p>
                  <p className="font-medium text-zinc-950">{confirmedOrder.shipping.fullName}</p>
                  <p className="text-zinc-600">{confirmedOrder.shipping.addressLine1}</p>
                  <p className="text-zinc-600">
                    {confirmedOrder.shipping.city}, {confirmedOrder.shipping.postalCode} ·{' '}
                    {confirmedOrder.shipping.country}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium text-zinc-500">Payment Method</p>
                  <p className="font-medium text-zinc-950 tabular-nums">
                    {confirmedOrder.payment.brand} •••• {confirmedOrder.payment.last4}
                  </p>
                  <p className="text-xs font-mono text-zinc-500 truncate">
                    Token: {confirmedOrder.payment.tokenId}
                  </p>
                </div>
              </div>

              <div className="p-4 sm:p-5 space-y-2.5">
                {confirmedOrder.items.map((item) => (
                  <div key={item.productId} className="flex items-center justify-between text-sm">
                    <span className="text-zinc-700">
                      <span className="font-mono text-xs text-zinc-500 mr-2">{item.qty}×</span>
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums font-medium text-zinc-950">
                      {formatCurrency(item.lineTotalCents)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="p-4 sm:p-5 space-y-1.5 text-sm">
                <div className="flex justify-between text-zinc-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(confirmedOrder.totals.subtotalCents)}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>Onboarding &amp; Setup</span>
                  <span className="font-mono tabular-nums">
                    {confirmedOrder.totals.shippingCents === 0
                      ? 'Complimentary'
                      : formatCurrency(confirmedOrder.totals.shippingCents)}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>VAT (15%)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(confirmedOrder.totals.taxCents)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-zinc-200 font-semibold text-zinc-950">
                  <span>Total Paid</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(confirmedOrder.totals.totalCents)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewOrders();
                }}
                className="min-h-[42px] px-4 py-2 text-sm font-medium text-[#003B8E] bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
              >
                View Booking History
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-5 py-2 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer"
              >
                Browse Services
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left: Client Billing & Payment Form */}
            <div className="lg:col-span-7 p-6 sm:p-8 space-y-6 border-b lg:border-b-0 lg:border-r border-zinc-200">
              {submitError && (
                <div
                  role="alert"
                  className="text-sm font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
                >
                  {submitError}
                </div>
              )}

              {/* Billing Details */}
              <fieldset className="space-y-4">
                <legend className="text-sm font-semibold text-zinc-950">
                  01. Client Billing &amp; Onboarding
                </legend>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="checkout-fullName" className="block text-xs font-medium text-zinc-700">
                      Full Name
                    </label>
                    <input
                      id="checkout-fullName"
                      type="text"
                      required
                      value={shipping.fullName}
                      onChange={(e) => setShipping({ ...shipping, fullName: e.target.value })}
                      placeholder="Elena Vance"
                      className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                    />
                    {fieldErrors.fullName && (
                      <p className="text-xs text-red-700">{fieldErrors.fullName}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="checkout-email" className="block text-xs font-medium text-zinc-700">
                      Email Address
                    </label>
                    <input
                      id="checkout-email"
                      type="email"
                      required
                      value={shipping.email}
                      onChange={(e) => setShipping({ ...shipping, email: e.target.value })}
                      placeholder="elena@studio.co"
                      className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                    />
                    {fieldErrors.email && (
                      <p className="text-xs text-red-700">{fieldErrors.email}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="checkout-address" className="block text-xs font-medium text-zinc-700">
                    Street Address
                  </label>
                  <input
                    id="checkout-address"
                    type="text"
                    required
                    value={shipping.addressLine1}
                    onChange={(e) => setShipping({ ...shipping, addressLine1: e.target.value })}
                    placeholder="420 Mercer Street, Suite 4B"
                    className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                  />
                  {fieldErrors.addressLine1 && (
                    <p className="text-xs text-red-700">{fieldErrors.addressLine1}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="checkout-city" className="block text-xs font-medium text-zinc-700">
                      City
                    </label>
                    <input
                      id="checkout-city"
                      type="text"
                      required
                      value={shipping.city}
                      onChange={(e) => setShipping({ ...shipping, city: e.target.value })}
                      placeholder="Addis Ababa"
                      className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                    />
                    {fieldErrors.city && (
                      <p className="text-xs text-red-700">{fieldErrors.city}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="checkout-postal" className="block text-xs font-medium text-zinc-700">
                      Postal Code
                    </label>
                    <input
                      id="checkout-postal"
                      type="text"
                      required
                      value={shipping.postalCode}
                      onChange={(e) => setShipping({ ...shipping, postalCode: e.target.value })}
                      placeholder="1000"
                      className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                    />
                    {fieldErrors.postalCode && (
                      <p className="text-xs text-red-700">{fieldErrors.postalCode}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="checkout-country" className="block text-xs font-medium text-zinc-700">
                      Country
                    </label>
                    <input
                      id="checkout-country"
                      type="text"
                      required
                      value={shipping.country}
                      onChange={(e) => setShipping({ ...shipping, country: e.target.value })}
                      className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                    />
                    {fieldErrors.country && (
                      <p className="text-xs text-red-700">{fieldErrors.country}</p>
                    )}
                  </div>
                </div>
              </fieldset>

              {/* Payment Card Details */}
              <fieldset className="space-y-4 pt-5 border-t border-zinc-200">
                <div className="flex items-center justify-between gap-4">
                  <legend className="text-sm font-semibold text-zinc-950">
                    02. Payment Authorization
                  </legend>
                  <button
                    type="button"
                    onClick={fillDemoVisa}
                    className="text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] hover:underline underline-offset-2 cursor-pointer"
                  >
                    Fill Demo Test Card
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="checkout-cardholder" className="block text-xs font-medium text-zinc-700">
                    Name on Card
                  </label>
                  <input
                    id="checkout-cardholder"
                    type="text"
                    required
                    value={card.cardholderName}
                    onChange={(e) => setCard({ ...card, cardholderName: e.target.value })}
                    placeholder="Elena Vance"
                    className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                  />
                  {fieldErrors.cardholderName && (
                    <p className="text-xs text-red-700">{fieldErrors.cardholderName}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="checkout-cardNumber" className="block text-xs font-medium text-zinc-700">
                      Card Number
                    </label>
                    <span className="text-xs font-mono text-zinc-500">{detectedBrand}</span>
                  </div>
                  <input
                    id="checkout-cardNumber"
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-number"
                    required
                    value={card.cardNumber}
                    onChange={(e) =>
                      setCard({ ...card, cardNumber: formatCardNumberDisplay(e.target.value) })
                    }
                    placeholder="4242 4242 4242 4242"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                  />
                  {fieldErrors.cardNumber && (
                    <p className="text-xs text-red-700">{fieldErrors.cardNumber}</p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="checkout-expMonth" className="block text-xs font-medium text-zinc-700">
                      Exp Month
                    </label>
                    <input
                      id="checkout-expMonth"
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      required
                      value={card.expMonth}
                      onChange={(e) =>
                        setCard({ ...card, expMonth: e.target.value.replace(/\D/g, '').slice(0, 2) })
                      }
                      placeholder="09"
                      className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="checkout-expYear" className="block text-xs font-medium text-zinc-700">
                      Exp Year
                    </label>
                    <input
                      id="checkout-expYear"
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={card.expYear}
                      onChange={(e) =>
                        setCard({ ...card, expYear: e.target.value.replace(/\D/g, '').slice(0, 4) })
                      }
                      placeholder="2029"
                      className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="checkout-cvc" className="block text-xs font-medium text-zinc-700">
                      CVC
                    </label>
                    <input
                      id="checkout-cvc"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={card.cvc}
                      onChange={(e) =>
                        setCard({ ...card, cvc: e.target.value.replace(/\D/g, '').slice(0, 4) })
                      }
                      placeholder="412"
                      className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:border-[#0066CC]"
                    />
                  </div>
                </div>

                {(fieldErrors.expiry || fieldErrors.cvc) && (
                  <div className="space-y-1">
                    {fieldErrors.expiry && <p className="text-xs text-red-700">{fieldErrors.expiry}</p>}
                    {fieldErrors.cvc && <p className="text-xs text-red-700">{fieldErrors.cvc}</p>}
                  </div>
                )}

                <p className="flex items-center gap-2 text-xs text-zinc-500 pt-1">
                  <ShieldCheck className="w-4 h-4 text-zinc-600 shrink-0" aria-hidden="true" />
                  <span>
                    Card details are validated via Luhn checksum and exchanged for a single-use token before inventory deduction.
                  </span>
                </p>
              </fieldset>
            </div>

            {/* Right: Locked Order Summary */}
            <div className="lg:col-span-5 bg-[#f8f9fa] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-zinc-200">
                  <h3 className="text-sm font-semibold text-zinc-950">Reserved Summary</h3>
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-[#003B8E] font-medium">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {String(Math.floor(remainingHoldSeconds / 60)).padStart(2, '0')}:
                      {String(remainingHoldSeconds % 60).padStart(2, '0')} hold
                    </span>
                  </span>
                </div>

                <ul className="space-y-3">
                  {items.map((item) => (
                    <li key={item.productId} className="flex items-start justify-between gap-3 text-sm">
                      <div>
                        <p className="font-medium text-zinc-950">{item.name}</p>
                        <p className="text-xs text-zinc-500 tabular-nums">
                          Qty {item.qty} · {item.sku}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-medium text-zinc-900">
                        {formatCurrency(item.lineTotalCents)}
                      </span>
                    </li>
                  ))}
                </ul>

                {totals && (
                  <div className="pt-4 border-t border-zinc-200 space-y-2 text-sm">
                    <div className="flex justify-between text-zinc-600">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">{formatCurrency(totals.subtotalCents)}</span>
                    </div>
                    <div className="flex justify-between text-zinc-600">
                      <span>Onboarding &amp; Setup</span>
                      <span className="font-mono tabular-nums">
                        {totals.shippingCents === 0 ? 'Complimentary' : formatCurrency(totals.shippingCents)}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-600">
                      <span>VAT (15%)</span>
                      <span className="font-mono tabular-nums">{formatCurrency(totals.taxCents)}</span>
                    </div>
                    <div className="flex justify-between pt-3 border-t border-zinc-200 text-base font-bold text-zinc-950">
                      <span>Total Due (ETB)</span>
                      <span className="font-mono tabular-nums">{formatCurrency(totals.totalCents)}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <button
                  type="submit"
                  disabled={submitting || items.length === 0}
                  className="w-full min-h-[46px] px-5 py-3 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] focus-visible:ring-offset-2"
                >
                  {submitting
                    ? 'Authorizing & Locking Stock...'
                    : totals
                    ? `Pay ${formatCurrency(totals.totalCents)} Now`
                    : 'Complete Order'}
                </button>
                <p className="text-xs text-zinc-500 text-center tabular-nums">
                  Idempotency protected · Atomic stock verification
                </p>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

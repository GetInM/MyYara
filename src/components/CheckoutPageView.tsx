import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Landmark,
  Lock,
  ShieldCheck,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CheckoutPayload } from '../hooks/useStorefront';
import type { PublicUser } from '../lib/auth';
import { formatCurrency, WOO_ORDER_STATUS_META } from '../lib/inventory';
import {
  detectCardBrand,
  formatCardNumberDisplay,
  validateCardInput,
  validateShippingDetails,
} from '../lib/payment';
import {
  COMPANY_BANK_ACCOUNTS,
  type BankTransferChannel,
  type CartLineItem,
  type CartTotals,
  type OrderRecord,
  type PaymentReceiptMeta,
  type ShippingDetails,
} from '../lib/types';
import { ReceiptViewerButton } from './ReceiptViewerButton';

interface CheckoutPageViewProps {
  authUser: PublicUser | null;
  authToken: string | null;
  items: CartLineItem[];
  totals: CartTotals | null;
  remainingHoldSeconds: number;
  receivedOrder: OrderRecord | null;
  onApplyCoupon: (code: string) => Promise<{ ok: boolean; message: string }>;
  onSubmitCheckout: (
    payload: CheckoutPayload
  ) => Promise<
    | { ok: true; order: OrderRecord }
    | { ok: false; message: string; fieldErrors?: Record<string, string> }
  >;
  onOrderReceived: (order: OrderRecord) => void;
  onBackToCart: () => void;
  onBackToShop: () => void;
  onViewAccountOrders: () => void;
  onMessageAdminAboutOrder?: (order: OrderRecord) => void;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `chk_${crypto.randomUUID()}`;
  }
  return `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function CheckoutPageView({
  authUser,
  authToken,
  items,
  totals,
  remainingHoldSeconds,
  receivedOrder,
  onApplyCoupon,
  onSubmitCheckout,
  onOrderReceived,
  onBackToCart,
  onBackToShop,
  onViewAccountOrders,
  onMessageAdminAboutOrder,
}: CheckoutPageViewProps) {
  const [shipping, setShipping] = useState<ShippingDetails>(() => ({
    fullName: authUser?.fullName ?? '',
    email: authUser?.email ?? '',
    company: authUser?.role === 'customer' ? authUser.company ?? '' : '',
    addressLine1: '',
    city: 'Addis Ababa',
    postalCode: '1000',
    country: 'Ethiopia',
    orderNotes: '',
  }));

  const [card, setCard] = useState({
    cardholderName: authUser?.fullName ?? '',
    cardNumber: '',
    expMonth: '',
    expYear: '',
    cvc: '',
  });

  const [paymentMethod, setPaymentMethod] = useState<'bank_transfer' | 'card'>('bank_transfer');
  const [bankChannel, setBankChannel] = useState<BankTransferChannel>('CBE');
  const [transferReference, setTransferReference] = useState('');
  const [uploadedReceipt, setUploadedReceipt] = useState<PaymentReceiptMeta | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [copiedAccount, setCopiedAccount] = useState<string | null>(null);

  const [showCouponBox, setShowCouponBox] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [couponNote, setCouponNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());

  useEffect(() => {
    setIdempotencyKey(generateIdempotencyKey());
  }, [items.length]);

  const detectedBrand = useMemo(() => detectCardBrand(card.cardNumber), [card.cardNumber]);

  const fillDemoVisa = () => {
    setCard({
      cardholderName: shipping.fullName.trim() || 'Hanna Girma',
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

  const handleCouponApply = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onApplyCoupon(couponInput);
    setCouponNote({ ok: res.ok, text: res.message });
    if (res.ok) setCouponInput('');
  };

  const handleCopyAccount = async (accountNumber: string) => {
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopiedAccount(accountNumber);
      window.setTimeout(() => {
        setCopiedAccount((prev) => (prev === accountNumber ? null : prev));
      }, 2000);
    } catch {
      setCopiedAccount(null);
    }
  };

  const handleReceiptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!authToken) {
      setReceiptError('Please sign in to upload a payment receipt.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setReceiptError('Receipt file must be 5 MB or smaller.');
      return;
    }

    setReceiptError(null);
    setUploadingReceipt(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/payments/receipt', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.receipt) {
        setReceiptError(data?.message || 'Unable to upload receipt. Use JPG, PNG, or PDF up to 5 MB.');
        return;
      }
      setUploadedReceipt(data.receipt as PaymentReceiptMeta);
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.receipt;
        return next;
      });
    } catch {
      setReceiptError('Network error while uploading receipt. Please try again.');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const sErrors = validateShippingDetails(shipping);
    const paymentErrors: Record<string, string> = {};

    if (paymentMethod === 'bank_transfer') {
      if (!uploadedReceipt) {
        paymentErrors.receipt = 'Please upload your bank transfer or Telebirr payment receipt.';
      }
    } else {
      Object.assign(paymentErrors, validateCardInput(card, new Date()));
    }

    const combined = { ...sErrors, ...paymentErrors };

    if (Object.keys(combined).length > 0) {
      setFieldErrors(combined);
      setSubmitError('Please review the highlighted billing and payment fields.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const result =
        paymentMethod === 'bank_transfer' && uploadedReceipt
          ? await onSubmitCheckout({
              paymentMethod: 'bank_transfer',
              shipping,
              bankTransfer: {
                bank: bankChannel,
                reference: transferReference.trim() || undefined,
                receiptId: uploadedReceipt.receiptId,
              },
              idempotencyKey,
            })
          : await onSubmitCheckout({
              paymentMethod: 'card',
              shipping,
              card,
              idempotencyKey,
            });

      if (!result.ok) {
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        setSubmitError(result.message);
        return;
      }

      onOrderReceived(result.order);
    } finally {
      setSubmitting(false);
    }
  };

  // ============================================================================
  // WooCommerce Order Received View (/order-received)
  // ============================================================================
  if (receivedOrder) {
    const statusInfo = WOO_ORDER_STATUS_META[receivedOrder.status] ?? {
      label: receivedOrder.status,
      description: '',
    };
    return (
      <div data-testid="woo-order-received" className="max-w-4xl mx-auto px-6 py-8 sm:py-12 space-y-7">
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 flex items-start gap-4">
          <div className="w-10 h-10 rounded-full bg-white border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-emerald-950">
              Thank you. Your order has been received.
            </h1>
            <p className="text-sm text-emerald-900">
              Order #{receivedOrder.orderId} is now in <strong>{statusInfo.label}</strong> status. Confirmation has been sent to{' '}
              <span className="font-semibold">{receivedOrder.shipping.email}</span>.
            </p>
          </div>
        </div>

        {/* Classic WooCommerce Order Overview Strip */}
        <ul className="grid grid-cols-2 sm:grid-cols-5 gap-4 bg-white border border-slate-200 rounded-2xl p-5 text-xs">
          <li className="space-y-1">
            <span className="text-slate-500 block">Order number</span>
            <strong className="font-mono text-sm text-[#002B6B]">{receivedOrder.orderId}</strong>
          </li>
          <li className="space-y-1">
            <span className="text-slate-500 block">Date</span>
            <strong className="text-sm text-slate-900 tabular-nums">
              {new Date(receivedOrder.createdAt).toLocaleDateString()}
            </strong>
          </li>
          <li className="space-y-1">
            <span className="text-slate-500 block">Status</span>
            <strong className="text-sm text-[#003B8E]">{statusInfo.label}</strong>
          </li>
          <li className="space-y-1">
            <span className="text-slate-500 block">Total</span>
            <strong className="font-mono text-sm text-slate-950 tabular-nums">
              {formatCurrency(receivedOrder.totals.totalCents)}
            </strong>
          </li>
          <li className="space-y-1 col-span-2 sm:col-span-1">
            <span className="text-slate-500 block">Payment method</span>
            <strong className="text-sm text-slate-900 block break-words">
              {receivedOrder.payment.method === 'bank_transfer'
                ? receivedOrder.paymentMethodTitle ||
                  `Bank Transfer — ${receivedOrder.payment.bankChannel ?? receivedOrder.payment.brand}`
                : `${receivedOrder.payment.brand} •••• ${receivedOrder.payment.last4}`}
            </strong>
          </li>
        </ul>

        {receivedOrder.payment.method === 'bank_transfer' && (
          <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 text-sm text-slate-800">
              <p className="font-semibold text-[#002B6B]">
                Bank Transfer Receipt Submitted — Awaiting Admin Verification
              </p>
              <p className="text-xs text-slate-600">
                Channel:{' '}
                <strong className="text-slate-900">
                  {receivedOrder.payment.bankChannel ?? receivedOrder.payment.brand}
                </strong>
                {receivedOrder.payment.bankAccountNumber && (
                  <>
                    {' · '}Account:{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {receivedOrder.payment.bankAccountNumber}
                    </span>
                  </>
                )}
                {receivedOrder.payment.transferReference && (
                  <>
                    {' · '}Ref:{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {receivedOrder.payment.transferReference}
                    </span>
                  </>
                )}
              </p>
            </div>
            {receivedOrder.payment.receipt && (
              <ReceiptViewerButton receipt={receivedOrder.payment.receipt} authToken={authToken} />
            )}
          </div>
        )}

        {/* Order Details Table */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 bg-[#f8f9fa] border-b border-slate-200">
            <h2 className="text-base font-bold text-[#002B6B]">Order details</h2>
          </div>
          <div className="p-6 space-y-4">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="pb-2.5">Product</th>
                  <th className="pb-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receivedOrder.items.map((item) => (
                  <tr key={item.productId}>
                    <td className="py-3 text-slate-800">
                      <span className="font-semibold">{item.name}</span> × {item.qty}
                      <span className="block text-xs font-mono text-slate-500">{item.sku}</span>
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums font-medium text-slate-950">
                      {formatCurrency(item.lineTotalCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 text-sm">
                <tr>
                  <th className="pt-3 font-medium text-slate-600">Subtotal</th>
                  <td className="pt-3 text-right font-mono tabular-nums">
                    {formatCurrency(receivedOrder.totals.subtotalCents)}
                  </td>
                </tr>
                {receivedOrder.totals.discountCents > 0 && (
                  <tr className="text-emerald-700">
                    <th className="pt-2 font-medium">
                      Discount ({receivedOrder.totals.couponCode})
                    </th>
                    <td className="pt-2 text-right font-mono tabular-nums">
                      -{formatCurrency(receivedOrder.totals.discountCents)}
                    </td>
                  </tr>
                )}
                <tr>
                  <th className="pt-2 font-medium text-slate-600">Onboarding &amp; Setup</th>
                  <td className="pt-2 text-right font-mono tabular-nums">
                    {receivedOrder.totals.shippingCents === 0
                      ? 'Complimentary'
                      : formatCurrency(receivedOrder.totals.shippingCents)}
                  </td>
                </tr>
                <tr>
                  <th className="pt-2 font-medium text-slate-600">VAT (15%)</th>
                  <td className="pt-2 text-right font-mono tabular-nums">
                    {formatCurrency(receivedOrder.totals.taxCents)}
                  </td>
                </tr>
                <tr className="text-base font-bold text-[#002B6B]">
                  <th className="pt-3 border-t border-slate-200">Total</th>
                  <td className="pt-3 border-t border-slate-200 text-right font-mono tabular-nums">
                    {formatCurrency(receivedOrder.totals.totalCents)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Billing Address + Actions */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-1 text-sm text-slate-700">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">
              Billing address
            </h3>
            <p className="font-semibold text-slate-950">{receivedOrder.shipping.fullName}</p>
            {receivedOrder.shipping.company && <p>{receivedOrder.shipping.company}</p>}
            <p>{receivedOrder.shipping.addressLine1}</p>
            <p>
              {receivedOrder.shipping.city}, {receivedOrder.shipping.postalCode}
            </p>
            <p>{receivedOrder.shipping.country}</p>
            <p className="text-xs text-slate-500 pt-1">{receivedOrder.shipping.email}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {onMessageAdminAboutOrder && authUser?.role !== 'admin' && (
              <button
                type="button"
                onClick={() => onMessageAdminAboutOrder(receivedOrder)}
                className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-medium text-[#C2410C] bg-orange-50 border border-orange-200 hover:bg-orange-100 rounded-lg cursor-pointer"
              >
                Message Admin about Order
              </button>
            )}
            <button
              type="button"
              onClick={onViewAccountOrders}
              className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-medium text-[#003B8E] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
            >
              My Account → Orders
            </button>
            <button
              type="button"
              onClick={onBackToShop}
              className="min-h-[42px] px-5 py-2 text-xs sm:text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg cursor-pointer"
            >
              Return to Shop
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="woo-checkout-page" className="max-w-[1280px] mx-auto px-6 py-8 sm:py-10 space-y-6">
      <div className="space-y-2">
        <button
          type="button"
          onClick={onBackToCart}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B8E] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Return to Cart</span>
        </button>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-bold text-[#002B6B]">Checkout</h1>
          {items.length > 0 && (
            <p className="inline-flex items-center gap-1.5 text-xs text-slate-600 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
              <span>
                Reservation hold:{' '}
                <strong className="font-mono text-[#003B8E]">
                  {String(Math.floor(remainingHoldSeconds / 60)).padStart(2, '0')}:
                  {String(remainingHoldSeconds % 60).padStart(2, '0')}
                </strong>
              </span>
            </p>
          )}
        </div>
      </div>

      {/* WooCommerce Coupon Notice Toggle */}
      {items.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 text-slate-700">
              <Tag className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
              <span>Have a coupon?</span>
              <button
                type="button"
                onClick={() => setShowCouponBox((v) => !v)}
                className="font-semibold text-[#003B8E] hover:underline cursor-pointer"
              >
                Click here to enter your code
              </button>
            </span>
          </div>
          {showCouponBox && (
            <form onSubmit={handleCouponApply} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="Coupon code (YARA10)"
                className="min-h-[40px] px-3 py-1.5 text-base sm:text-sm border border-slate-300 rounded-lg bg-white"
              />
              <button
                type="submit"
                className="min-h-[36px] px-4 py-1.5 text-xs font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg cursor-pointer"
              >
                Apply coupon
              </button>
              {couponNote && (
                <span className={`text-xs font-medium ${couponNote.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                  {couponNote.text}
                </span>
              )}
            </form>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
          <p className="text-base font-semibold text-slate-900">Your cart is empty.</p>
          <button
            type="button"
            onClick={onBackToShop}
            className="min-h-[42px] px-5 py-2 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg cursor-pointer"
          >
            Browse Services
          </button>
        </div>
      ) : (
        <form onSubmit={handlePlaceOrder} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* Left 7 Columns: WooCommerce Billing Details */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
            <h2 className="text-lg font-bold text-[#002B6B] pb-3 border-b border-slate-100">
              Billing details
            </h2>

            {submitError && (
              <div role="alert" className="text-sm font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                {submitError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="wc-fullName" className="block text-xs font-medium text-slate-700">
                  Full Name *
                </label>
                <input
                  id="wc-fullName"
                  type="text"
                  required
                  value={shipping.fullName}
                  onChange={(e) => setShipping({ ...shipping, fullName: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.fullName && <p className="text-xs text-red-700">{fieldErrors.fullName}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="wc-email" className="block text-xs font-medium text-slate-700">
                  Email Address *
                </label>
                <input
                  id="wc-email"
                  type="email"
                  required
                  value={shipping.email}
                  onChange={(e) => setShipping({ ...shipping, email: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.email && <p className="text-xs text-red-700">{fieldErrors.email}</p>}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wc-company" className="block text-xs font-medium text-slate-700">
                Company / Organization (optional)
              </label>
              <input
                id="wc-company"
                type="text"
                value={shipping.company ?? ''}
                onChange={(e) => setShipping({ ...shipping, company: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wc-address" className="block text-xs font-medium text-slate-700">
                Street Address *
              </label>
              <input
                id="wc-address"
                type="text"
                required
                value={shipping.addressLine1}
                onChange={(e) => setShipping({ ...shipping, addressLine1: e.target.value })}
                placeholder="Bole Road, Woreda 03"
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
              />
              {fieldErrors.addressLine1 && <p className="text-xs text-red-700">{fieldErrors.addressLine1}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="wc-city" className="block text-xs font-medium text-slate-700">
                  Town / City *
                </label>
                <input
                  id="wc-city"
                  type="text"
                  required
                  value={shipping.city}
                  onChange={(e) => setShipping({ ...shipping, city: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.city && <p className="text-xs text-red-700">{fieldErrors.city}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="wc-postal" className="block text-xs font-medium text-slate-700">
                  Postal Code *
                </label>
                <input
                  id="wc-postal"
                  type="text"
                  required
                  value={shipping.postalCode}
                  onChange={(e) => setShipping({ ...shipping, postalCode: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.postalCode && <p className="text-xs text-red-700">{fieldErrors.postalCode}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="wc-country" className="block text-xs font-medium text-slate-700">
                  Country *
                </label>
                <input
                  id="wc-country"
                  type="text"
                  required
                  value={shipping.country}
                  onChange={(e) => setShipping({ ...shipping, country: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.country && <p className="text-xs text-red-700">{fieldErrors.country}</p>}
              </div>
            </div>

            <div className="space-y-1.5 pt-2">
              <label htmlFor="wc-orderNotes" className="block text-xs font-medium text-slate-700">
                Order notes (optional)
              </label>
              <textarea
                id="wc-orderNotes"
                rows={3}
                value={shipping.orderNotes ?? ''}
                onChange={(e) => setShipping({ ...shipping, orderNotes: e.target.value })}
                placeholder="Notes about your software requirements, repository, or preferred kickoff dates..."
                className="w-full px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
              />
            </div>
          </div>

          {/* Right 5 Columns: Your Order Review & Payment Tokenization */}
          <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
            <h2 className="text-lg font-bold text-[#002B6B] pb-3 border-b border-slate-100">
              Your order
            </h2>

            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="pb-2">Product</th>
                  <th className="pb-2 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.productId}>
                    <td className="py-2.5 text-slate-800">
                      {item.name} <strong className="font-mono text-xs">× {item.qty}</strong>
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-medium">
                      {formatCurrency(item.lineTotalCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
              {totals && (
                <tfoot className="border-t border-slate-200 text-sm">
                  <tr>
                    <th className="pt-3 font-medium text-slate-600">Subtotal</th>
                    <td className="pt-3 text-right font-mono tabular-nums">
                      {formatCurrency(totals.subtotalCents)}
                    </td>
                  </tr>
                  {totals.discountCents > 0 && (
                    <tr className="text-emerald-700">
                      <th className="pt-1.5 font-medium">Coupon ({totals.couponCode})</th>
                      <td className="pt-1.5 text-right font-mono tabular-nums">
                        -{formatCurrency(totals.discountCents)}
                      </td>
                    </tr>
                  )}
                  <tr>
                    <th className="pt-1.5 font-medium text-slate-600">Onboarding</th>
                    <td className="pt-1.5 text-right font-mono tabular-nums">
                      {totals.shippingCents === 0 ? 'Complimentary' : formatCurrency(totals.shippingCents)}
                    </td>
                  </tr>
                  <tr>
                    <th className="pt-1.5 font-medium text-slate-600">VAT (15%)</th>
                    <td className="pt-1.5 text-right font-mono tabular-nums">
                      {formatCurrency(totals.taxCents)}
                    </td>
                  </tr>
                  <tr className="text-base font-bold text-[#002B6B]">
                    <th className="pt-3 border-t border-slate-200">Total (ETB)</th>
                    <td className="pt-3 border-t border-slate-200 text-right font-mono tabular-nums">
                      {formatCurrency(totals.totalCents)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>

            {/* Payment Method Selector */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                Payment Method
              </p>
              <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Payment method">
                <button
                  type="button"
                  role="radio"
                  aria-checked={paymentMethod === 'bank_transfer'}
                  data-testid="payment-method-bank"
                  onClick={() => {
                    setPaymentMethod('bank_transfer');
                    setSubmitError(null);
                  }}
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-2 text-xs font-semibold ${
                    paymentMethod === 'bank_transfer'
                      ? 'bg-blue-50 border-[#003B8E] text-[#002B6B] ring-1 ring-[#003B8E]'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <Landmark className="w-4 h-4 shrink-0 text-[#003B8E]" aria-hidden="true" />
                  <span className="leading-tight">Bank Transfer / Telebirr</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={paymentMethod === 'card'}
                  data-testid="payment-method-card"
                  onClick={() => {
                    setPaymentMethod('card');
                    setSubmitError(null);
                  }}
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-2 text-xs font-semibold ${
                    paymentMethod === 'card'
                      ? 'bg-blue-50 border-[#003B8E] text-[#002B6B] ring-1 ring-[#003B8E]'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <CreditCard className="w-4 h-4 shrink-0 text-[#003B8E]" aria-hidden="true" />
                  <span className="leading-tight">Card Payment</span>
                </button>
              </div>
            </div>

            {paymentMethod === 'bank_transfer' ? (
              <div
                data-testid="bank-transfer-panel"
                className="bg-[#f8f9fa] border border-slate-200 rounded-xl p-4 space-y-4"
              >
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <Landmark className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
                    <span>Company Bank Accounts</span>
                  </span>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Transfer the exact total to one of the Yara Technologies accounts below, then upload your payment receipt for admin verification.
                  </p>
                </div>

                <div className="space-y-2.5" role="radiogroup" aria-label="Select company bank account">
                  {COMPANY_BANK_ACCOUNTS.map((acct) => {
                    const selected = bankChannel === acct.channel;
                    const copied = copiedAccount === acct.accountNumber;
                    return (
                      <div
                        key={acct.channel}
                        onClick={() => setBankChannel(acct.channel)}
                        role="radio"
                        tabIndex={0}
                        aria-checked={selected}
                        data-testid={`bank-option-${acct.channel.toLowerCase()}`}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setBankChannel(acct.channel);
                          }
                        }}
                        className={`rounded-xl border p-3.5 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                          selected
                            ? 'bg-white border-[#003B8E] ring-1 ring-[#003B8E]'
                            : 'bg-white/80 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                                selected ? 'border-[#003B8E]' : 'border-slate-400'
                              }`}
                            >
                              {selected && <span className="w-2 h-2 rounded-full bg-[#003B8E]" />}
                            </span>
                            <span className="text-xs font-bold text-[#002B6B]">{acct.label}</span>
                          </div>
                          <p className="pl-5.5 font-mono text-sm font-bold text-slate-950 tracking-wide select-all">
                            {acct.accountNumber}
                          </p>
                          <p className="pl-5.5 text-xs text-slate-500">{acct.accountName}</p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleCopyAccount(acct.accountNumber);
                          }}
                          aria-label={`Copy ${acct.channel} account number`}
                          className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 text-xs font-medium text-[#003B8E] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg shrink-0 cursor-pointer"
                        >
                          {copied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                              <span className="text-emerald-700">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="yara-transfer-ref" className="block text-xs font-medium text-slate-700">
                    Transaction Reference / FT Number (optional)
                  </label>
                  <input
                    id="yara-transfer-ref"
                    type="text"
                    value={transferReference}
                    onChange={(e) => setTransferReference(e.target.value)}
                    placeholder={bankChannel === 'CBE' ? 'e.g. FT26120ABC91' : 'e.g. BJK9823104'}
                    className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="yara-receipt-upload" className="block text-xs font-medium text-slate-700">
                    Upload Payment Receipt * (JPG, PNG, or PDF · max 5 MB)
                  </label>

                  {!uploadedReceipt ? (
                    <label
                      htmlFor="yara-receipt-upload"
                      className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer bg-white ${
                        fieldErrors.receipt || receiptError
                          ? 'border-red-300 bg-red-50/40'
                          : 'border-slate-300 hover:border-[#003B8E]'
                      }`}
                    >
                      <Upload className="w-5 h-5 text-[#003B8E]" aria-hidden="true" />
                      <span className="text-xs font-semibold text-[#002B6B]">
                        {uploadingReceipt ? 'Uploading receipt...' : 'Choose receipt image or PDF'}
                      </span>
                      <span className="text-xs text-slate-500">
                        Screenshot from CBE Birr / mobile banking or Telebirr slip
                      </span>
                      <input
                        id="yara-receipt-upload"
                        data-testid="receipt-file-input"
                        type="file"
                        accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                        disabled={uploadingReceipt}
                        onChange={(e) => void handleReceiptFileChange(e)}
                        className="sr-only"
                      />
                    </label>
                  ) : (
                    <div
                      data-testid="uploaded-receipt-card"
                      className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-emerald-950 truncate">
                            {uploadedReceipt.filename}
                          </p>
                          <p className="text-xs text-emerald-800 font-mono tabular-nums">
                            Uploaded · {Math.max(1, Math.round(uploadedReceipt.sizeBytes / 1024))} KB
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setUploadedReceipt(null)}
                          aria-label="Remove uploaded receipt"
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100 rounded-lg cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      </div>
                      <ReceiptViewerButton
                        receipt={uploadedReceipt}
                        authToken={authToken}
                        compact
                      />
                    </div>
                  )}

                  {(receiptError || fieldErrors.receipt) && (
                    <p role="alert" className="text-xs text-red-700">
                      {receiptError || fieldErrors.receipt}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              /* Card Payment Box */
              <div className="bg-[#f8f9fa] border border-slate-200 rounded-xl p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <Lock className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
                    <span>Tokenized Card Payment</span>
                  </span>
                  <button
                    type="button"
                    data-testid="fill-demo-card-btn"
                    onClick={fillDemoVisa}
                    className="text-xs font-semibold text-[#C2410C] hover:underline cursor-pointer"
                  >
                    Fill Demo Test Card
                  </button>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="wc-cardholder" className="block text-xs font-medium text-slate-700">
                      Cardholder Name
                    </label>
                    <input
                      id="wc-cardholder"
                      type="text"
                      required
                      value={card.cardholderName}
                      onChange={(e) => setCard({ ...card, cardholderName: e.target.value })}
                      className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg"
                    />
                    {fieldErrors.cardholderName && (
                      <p className="text-xs text-red-700">{fieldErrors.cardholderName}</p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <label htmlFor="wc-cardNumber" className="font-medium text-slate-700">
                        Card Number
                      </label>
                      <span className="font-mono text-slate-500">{detectedBrand}</span>
                    </div>
                    <input
                      id="wc-cardNumber"
                      type="text"
                      inputMode="numeric"
                      required
                      value={card.cardNumber}
                      onChange={(e) =>
                        setCard({ ...card, cardNumber: formatCardNumberDisplay(e.target.value) })
                      }
                      placeholder="4242 4242 4242 4242"
                      className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                    />
                    {fieldErrors.cardNumber && (
                      <p className="text-xs text-red-700">{fieldErrors.cardNumber}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <label htmlFor="wc-expMonth" className="block text-xs font-medium text-slate-700">
                        MM
                      </label>
                      <input
                        id="wc-expMonth"
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        required
                        value={card.expMonth}
                        onChange={(e) =>
                          setCard({ ...card, expMonth: e.target.value.replace(/\D/g, '').slice(0, 2) })
                        }
                        placeholder="09"
                        className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="wc-expYear" className="block text-xs font-medium text-slate-700">
                        YYYY
                      </label>
                      <input
                        id="wc-expYear"
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={card.expYear}
                        onChange={(e) =>
                          setCard({ ...card, expYear: e.target.value.replace(/\D/g, '').slice(0, 4) })
                        }
                        placeholder="2029"
                        className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="wc-cvc" className="block text-xs font-medium text-slate-700">
                        CVC
                      </label>
                      <input
                        id="wc-cvc"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={card.cvc}
                        onChange={(e) =>
                          setCard({ ...card, cvc: e.target.value.replace(/\D/g, '').slice(0, 4) })
                        }
                        placeholder="412"
                        className="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  {(fieldErrors.expiry || fieldErrors.cvc) && (
                    <p className="text-xs text-red-700">{fieldErrors.expiry || fieldErrors.cvc}</p>
                  )}
                </div>
              </div>
            )}

            <button
              type="submit"
              data-testid="woo-place-order-btn"
              disabled={submitting || uploadingReceipt}
              className="w-full min-h-[46px] px-5 py-3 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting
                ? 'Placing order...'
                : paymentMethod === 'bank_transfer'
                ? totals
                  ? `Submit order & receipt — ${formatCurrency(totals.totalCents)}`
                  : 'Submit order & receipt'
                : totals
                ? `Place order — ${formatCurrency(totals.totalCents)}`
                : 'Place order'}
            </button>

            <p className="text-xs text-slate-500 flex items-center justify-center gap-1.5 text-center">
              <ShieldCheck className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
              <span>
                {paymentMethod === 'bank_transfer'
                  ? 'Order placed On Hold until receipt is verified by admin'
                  : 'Single-use tokenization · Atomic inventory lock'}
              </span>
            </p>
          </aside>
        </form>
      )}
    </div>
  );
}

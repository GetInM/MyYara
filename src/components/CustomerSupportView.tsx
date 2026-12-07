import {
  ArrowLeft,
  ArrowRight,
  Headphones,
  LifeBuoy,
  Mail,
  MessageSquare,
  Phone,
  ShieldCheck,
  ShoppingCart,
  Wrench,
} from 'lucide-react';
import { formatCurrency } from '../lib/inventory';
import type { ProductPublicView } from '../lib/types';

interface SupportServiceItem {
  id: string;
  code: string;
  title: string;
  responseSla: string;
  priceLabel: string;
  description: string;
  includes: string[];
  icon: typeof Headphones;
  ctaLabel: string;
  initialMessage: string;
}

const CUSTOMER_SUPPORT_SERVICES: SupportServiceItem[] = [
  {
    id: 'sup-live-help',
    code: '01. Live Desk',
    title: 'Direct Support Chat & Troubleshooting',
    responseSla: 'Same-day response',
    priceLabel: 'Complimentary',
    description:
      'Get direct answers on orders, downloads, billing in ETB, or general software usage straight inside your Yara message thread.',
    includes: [
      'Real-time in-platform messaging with read receipts',
      'Upload screenshots or PDF error logs (up to 5 MB)',
      'Order status & deliverable link assistance',
    ],
    icon: MessageSquare,
    ctaLabel: 'Start Support Chat',
    initialMessage: 'Hi Abdulaziz, I need assistance from Yara Customer Support regarding: ',
  },
  {
    id: 'sup-incident-fix',
    code: '02. Incident Desk',
    title: 'Priority Bug Fix & Issue Resolution',
    responseSla: '4-hour triage SLA',
    priceLabel: 'ETB 4,500 / incident',
    description:
      'Focused diagnostics and hotfix patching for production errors, broken extensions, payment webhook failures, or build regressions.',
    includes: [
      'Root-cause investigation & reproducible patch',
      'Staging verification before production rollout',
      'Written post-incident summary notes',
    ],
    icon: Wrench,
    ctaLabel: 'Request Bug Fix',
    initialMessage:
      'Hi Abdulaziz, I would like to request Priority Bug Fix & Issue Resolution (ETB 4,500 / incident). Issue details: ',
  },
  {
    id: 'sup-sla-retainer',
    code: '03. Ongoing Care',
    title: 'Monthly Support & SLA Maintenance',
    responseSla: 'Guaranteed 4-hour SLA',
    priceLabel: 'ETB 18,000 / month',
    description:
      'Recurring technical support covering uptime monitoring, dependency and security patches, backup checks, and priority developer access.',
    includes: [
      'Dedicated monthly support & maintenance hours',
      'Security patch cycles & runtime updates',
      'Direct priority line for urgent production questions',
    ],
    icon: ShieldCheck,
    ctaLabel: 'Inquire About Retainer',
    initialMessage:
      'Hi Abdulaziz, I would like to enroll in Monthly Support & SLA Maintenance (ETB 18,000 / month).',
  },
  {
    id: 'sup-onboarding',
    code: '04. Setup & Care',
    title: 'Deployment, Migration & Handover Support',
    responseSla: 'Scheduled within 24h',
    priceLabel: 'ETB 8,500 / session',
    description:
      'Guided setup help for hosting deployments, domain & SSL configuration, environment variables, database backups, and team walkthroughs.',
    includes: [
      'Live deployment & environment troubleshooting',
      'SSL, domain DNS & email notification verification',
      'Recorded handover checklist for your team',
    ],
    icon: LifeBuoy,
    ctaLabel: 'Book Support Session',
    initialMessage:
      'Hi Abdulaziz, I would like to book a Deployment, Migration & Handover Support session (ETB 8,500).',
  },
];

interface CustomerSupportViewProps {
  isAuthenticated: boolean;
  isAdmin: boolean;
  supportCatalogProducts: ProductPublicView[];
  actionBusyId: string | null;
  onBack: () => void;
  onStartSupportMessage: (initialText?: string) => void;
  onAddToBag?: (product: ProductPublicView) => void;
  onInspectProduct?: (product: ProductPublicView) => void;
}

export function CustomerSupportView({
  isAuthenticated,
  isAdmin,
  supportCatalogProducts,
  actionBusyId,
  onBack,
  onStartSupportMessage,
  onAddToBag,
  onInspectProduct,
}: CustomerSupportViewProps) {
  return (
    <div
      data-testid="customer-support-page"
      className="max-w-[1280px] mx-auto px-6 py-8 sm:py-12 space-y-10"
    >
      {/* Top Heading */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-7 border-b border-slate-200">
        <div className="space-y-2.5 max-w-2xl">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B8E] hover:underline underline-offset-4 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isAuthenticated ? 'Back to Shop' : 'Back to Home'}</span>
          </button>
          <p className="text-xs sm:text-sm font-semibold text-[#C2410C]">
            Yara Technologies · Customer Support Services
          </p>
          <h1
            className="font-bold text-[#002B6B] tracking-tight leading-[1.12] text-balance"
            style={{ fontSize: 'clamp(1.875rem, 3.4vw, 3rem)' }}
          >
            Dedicated customer support &amp; ongoing technical care.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Focused support services only — direct troubleshooting chat, priority bug fixes, deployment assistance, and monthly maintenance SLAs handled by Abdulaziz Alemu.
          </p>
        </div>

        {!isAdmin && (
          <div className="shrink-0">
            <button
              type="button"
              data-testid="support-hero-chat-btn"
              onClick={() => onStartSupportMessage()}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Headphones className="w-4 h-4 text-orange-300" aria-hidden="true" />
              <span>Open Support Message</span>
            </button>
          </div>
        )}
      </section>

      {/* Customer Support Services Grid */}
      <section aria-label="Customer Support Services" className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {CUSTOMER_SUPPORT_SERVICES.map((svc) => {
          const Icon = svc.icon;
          return (
            <article
              key={svc.id}
              data-testid={`support-service-${svc.id}`}
              className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-6"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#C2410C]">
                      {svc.code} · {svc.responseSla}
                    </p>
                    <h2 className="text-xl font-bold text-[#002B6B] leading-snug">{svc.title}</h2>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#003B8E] shrink-0">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                </div>

                <p className="text-base text-slate-600 leading-relaxed">{svc.description}</p>

                <ul className="space-y-1.5 text-sm text-slate-600 pt-2 border-t border-slate-100">
                  {svc.includes.map((point) => (
                    <li key={point} className="flex items-start gap-2 pt-1">
                      <span className="text-[#003B8E] font-bold" aria-hidden="true">
                        ·
                      </span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                <span className="font-mono tabular-nums text-base font-bold text-[#002B6B]">
                  {svc.priceLabel}
                </span>
                {!isAdmin && (
                  <button
                    type="button"
                    data-testid={`support-cta-${svc.id}`}
                    onClick={() => onStartSupportMessage(svc.initialMessage)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>{svc.ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-orange-300" aria-hidden="true" />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Live Support Retainer Packages from Catalog (signed-in customers only) */}
      {isAuthenticated && supportCatalogProducts.length > 0 && (
        <section className="space-y-4 pt-2 border-t border-slate-200/80">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#C2410C]">Active Support Plans</p>
            <h2 className="text-xl font-bold text-[#002B6B] tracking-tight">
              Bookable maintenance &amp; support retainers
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {supportCatalogProducts.map((product) => {
              const busy = actionBusyId === product.id;
              return (
                <article
                  key={product.id}
                  data-testid={`support-catalog-${product.id}`}
                  className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {product.sku} · {product.availableStock} slots available · {product.leadTime}
                    </p>
                    <h3 className="text-base font-bold text-[#002B6B]">{product.name}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{product.tagline}</p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <span className="font-mono tabular-nums text-base font-bold text-[#002B6B]">
                      {formatCurrency(product.priceCents)}
                    </span>
                    <div className="flex items-center gap-2">
                      {onInspectProduct && (
                        <button
                          type="button"
                          onClick={() => onInspectProduct(product)}
                          className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                        >
                          Details
                        </button>
                      )}
                      {onAddToBag && (
                        <button
                          type="button"
                          disabled={busy || product.availableStock <= 0}
                          onClick={() => onAddToBag(product)}
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{busy ? 'Adding...' : 'Reserve Plan'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Direct Support Contact Strip */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <img
            src="/assets/aistudio/photo_5774106990425608223_x__1__5c4be91b.jpg"
            alt="Abdulaziz Alemu — Lead Engineer & Support"
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-xl object-cover object-top border border-slate-200 shrink-0"
          />
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[#C2410C]">Lead Support Engineer</p>
            <h2 className="text-lg font-bold text-[#002B6B]">Abdulaziz Alemu</h2>
            <p className="text-sm text-slate-600">
              Addis Ababa, Ethiopia · Mon–Sat, 09:00–19:00 EAT
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-700">
          <a
            href="mailto:abdulazizalemu0@gmail.com"
            className="inline-flex items-center gap-1.5 hover:text-[#003B8E] hover:underline underline-offset-4"
          >
            <Mail className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
            <span>abdulazizalemu0@gmail.com</span>
          </a>
          <a
            href="tel:+251902452700"
            className="inline-flex items-center gap-1.5 font-mono tabular-nums hover:text-[#003B8E] hover:underline underline-offset-4"
          >
            <Phone className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
            <span>+251902452700</span>
          </a>
          <a
            href="tel:+251909639595"
            className="inline-flex items-center gap-1.5 font-mono tabular-nums hover:text-[#003B8E] hover:underline underline-offset-4"
          >
            <Phone className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
            <span>+251909639595</span>
          </a>
        </div>
      </section>
    </div>
  );
}

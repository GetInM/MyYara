import { ArrowRight, Layers, Lock, MessageSquare, RefreshCw, ShieldCheck } from 'lucide-react';
import { WOO_PLATFORM_EXTENSIONS } from '../lib/inventory';
import type { ProductCategory } from '../lib/types';

const HERO_IMAGE = '/src/assets/images/hero_yara_workspace_1796360625763.jpg';

const LANDING_CATEGORIES: Array<{ category: ProductCategory; description: string }> = [
  {
    category: 'Web Applications',
    description:
      'Custom full-stack React, TypeScript & SQL SaaS platforms and enterprise operations portals with role-based access.',
  },
  {
    category: 'Mobile Applications',
    description:
      'Cross-platform Android & iOS business, delivery, and field apps with push alerts, offline sync & store submission.',
  },
  {
    category: 'Ecommerce Applications',
    description:
      'Online storefronts and multi-vendor marketplaces in ETB with Chapa, Telebirr, card checkout & live inventory holds.',
  },
  {
    category: 'SMS (Student Management Systems)',
    description:
      'Complete school & college portal for admissions, attendance, gradebooks, transcripts, tuition billing & parent access.',
  },
  {
    category: 'HMS (Hospital Management Systems)',
    description:
      'Clinical EMR, appointments, OPD/IPD triage, lab orders, pharmacy inventory & cash or insurance hospital billing.',
  },
  {
    category: 'HRMS (Human Resource Management System)',
    description:
      'Employee profiles, attendance logs, leave workflows, automated Ethiopian payroll, tax/pension slips & reviews.',
  },
];

interface LandingWelcomeViewProps {
  onGetStarted: (role?: 'customer' | 'admin' | 'guest') => void;
}

export function LandingWelcomeView({ onGetStarted }: LandingWelcomeViewProps) {
  return (
    <div data-testid="woo-landing-welcome" className="max-w-[1280px] mx-auto px-6 py-8 sm:py-12 space-y-14">
      {/* Yara Get Started Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-7 sm:p-9 flex flex-col justify-between gap-7">
          <div className="space-y-4">
            <p className="text-xs sm:text-sm font-semibold text-[#C2410C]">
              Yara Technologies · Service Platform
            </p>
            <h1
              className="font-bold text-[#002B6B] tracking-tight leading-[1.12] text-balance"
              style={{ fontSize: 'clamp(2rem, 3.6vw, 3.125rem)' }}
            >
              Launch software &amp; digital services built for growth.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-[44ch]">
              Explore Web, Mobile &amp; Ecommerce applications alongside SMS, HMS, and HRMS platforms powered by Yara in Ethiopian Birr (ETB).
            </p>
          </div>

          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="landing-get-started-btn"
                onClick={() => onGetStarted('customer')}
                className="inline-flex items-center gap-2 min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC] focus-visible:ring-offset-2"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4 text-orange-300" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="landing-guest-chat-btn"
                onClick={() => onGetStarted('guest')}
                className="inline-flex items-center gap-2 min-h-[46px] px-4 py-2.5 text-sm font-medium text-[#003B8E] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                <span>Message Admin</span>
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Sign in or register as a Customer or Store Admin to unlock Shop, Cart, Checkout &amp; Workspace, or message admin directly as a guest.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-slate-200 bg-slate-200 aspect-[16/9] lg:aspect-auto lg:min-h-[360px]">
          <img
            src={HERO_IMAGE}
            alt="Yara Technologies software engineering workstation"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* Application Categories Showcase */}
      <section id="landing-services" className="scroll-mt-20 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-xs sm:text-sm font-semibold text-[#C2410C]">Application Categories</p>
            <h2 className="text-2xl sm:text-[2rem] font-bold text-[#002B6B] tracking-tight leading-tight">
              Choose your software &amp; management platform
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onGetStarted('customer')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#003B8E] hover:underline underline-offset-4 whitespace-nowrap cursor-pointer self-start sm:self-auto"
          >
            <span>Open full catalog with Customer account</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {LANDING_CATEGORIES.map((item, idx) => (
            <div
              key={item.category}
              data-testid={`landing-category-${idx + 1}`}
              className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#C2410C]">
                  0{idx + 1}. Category
                </p>
                <h3 className="text-lg font-bold text-[#002B6B] leading-snug">{item.category}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>
              </div>
              <button
                type="button"
                onClick={() => onGetStarted('customer')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#003B8E] hover:underline underline-offset-4 self-start cursor-pointer"
              >
                <span>Get started</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Common Yara Storefront Modules */}
      <section id="landing-extensions" className="scroll-mt-20 space-y-5 pt-2 border-t border-slate-200/80">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-xs sm:text-sm font-semibold text-[#C2410C]">Yara Core Architecture</p>
            <h2 className="text-2xl sm:text-[2rem] font-bold text-[#002B6B] tracking-tight leading-tight">
              Built-in store extensions &amp; workflows
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onGetStarted('customer')}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors whitespace-nowrap cursor-pointer self-start sm:self-auto"
          >
            <Layers className="w-4 h-4 text-orange-300" aria-hidden="true" />
            <span>Get Started</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {WOO_PLATFORM_EXTENSIONS.slice(0, 3).map((ext) => (
            <div key={ext.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#C2410C]">{ext.category}</span>
                <span className="font-mono text-emerald-700">{ext.planLabel}</span>
              </div>
              <h3 className="text-base font-bold text-[#002B6B] leading-snug">{ext.name}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{ext.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Safeguards Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-2 border-t border-slate-200/80">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <Lock className="w-5 h-5 text-[#003B8E]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-950">10-Minute Slot Hold</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Server-enforced cart reservations hold dedicated sprint windows safely while completing checkout.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <ShieldCheck className="w-5 h-5 text-[#EA580C]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-950">Direct Customer ↔ Admin Inbox</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Discuss deliverables, share screenshots or PDFs, and receive verified download releases inside Yara.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <RefreshCw className="w-5 h-5 text-[#0066CC]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-950">Role-Isolated Storefront</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Customer accounts, Store Admin console, and Guest inquiry threads operate in cleanly separated sessions.
          </p>
        </div>
      </section>
    </div>
  );
}

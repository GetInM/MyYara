import { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductMediaProps {
  imageUrl: string | null;
  name: string;
  sku: string;
  className?: string;
}

export function ProductMedia({ imageUrl, name, sku, className = '' }: ProductMediaProps) {
  const [failed, setFailed] = useState(false);

  if (!imageUrl) {
    const isChromeExt = sku === 'YRA-EXT-01';
    const isIdePlugin = sku === 'YRA-EXT-02';
    const isPaymentApi = sku === 'YRA-API-01';

    return (
      <div
        className={`relative w-full aspect-[4/3] bg-gradient-to-br from-[#F1F5FB] via-[#E6EEF9] to-[#DCE7F6] flex items-center justify-center overflow-hidden ${className}`}
        aria-label={`${name} service illustration`}
      >
        {isChromeExt ? (
          <svg viewBox="0 0 400 300" className="w-full h-full" role="img" aria-label={`Browser extension graphic for ${name}`}>
            <line x1="32" y1="252" x2="368" y2="252" stroke="#B7C7DF" strokeWidth="1" strokeDasharray="3 3" />
            <rect x="44" y="46" width="268" height="186" rx="12" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
            <rect x="44" y="46" width="268" height="32" rx="12" fill="#F1F5F9" />
            <circle cx="64" cy="62" r="4" fill="#CBD5E1" />
            <circle cx="78" cy="62" r="4" fill="#CBD5E1" />
            <circle cx="92" cy="62" r="4" fill="#CBD5E1" />
            <rect x="112" y="54" width="144" height="16" rx="4" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1" />
            <rect x="64" y="96" width="130" height="12" rx="4" fill="#E2E8F0" />
            <rect x="64" y="118" width="108" height="8" rx="3" fill="#EEF2F6" />
            <rect x="64" y="134" width="122" height="8" rx="3" fill="#EEF2F6" />
            <rect x="64" y="162" width="104" height="44" rx="8" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="1" />
            {/* Extension side-panel overlay */}
            <rect x="216" y="70" width="140" height="174" rx="12" fill="#003B8E" />
            <circle cx="240" cy="96" r="10" fill="#EA580C" />
            <text x="258" y="100" fill="#FFFFFF" fontSize="11" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
              MV3 PANEL
            </text>
            <rect x="232" y="122" width="108" height="24" rx="6" fill="#FFFFFF" opacity="0.14" />
            <rect x="232" y="154" width="108" height="24" rx="6" fill="#FFFFFF" opacity="0.14" />
            <rect x="232" y="196" width="108" height="28" rx="6" fill="#EA580C" />
            <text x="256" y="214" fill="#FFFFFF" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
              SYNC ACTIVE
            </text>
            <text x="48" y="268" fill="#475569" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {sku} · MANIFEST V3
            </text>
          </svg>
        ) : isIdePlugin ? (
          <svg viewBox="0 0 400 300" className="w-full h-full" role="img" aria-label={`Editor and CMS plugin graphic for ${name}`}>
            <line x1="32" y1="252" x2="368" y2="252" stroke="#B7C7DF" strokeWidth="1" strokeDasharray="3 3" />
            <rect x="50" y="48" width="300" height="190" rx="12" fill="#0F172A" stroke="#1E293B" strokeWidth="1.5" />
            <rect x="50" y="48" width="66" height="190" rx="12" fill="#002B6B" />
            <rect x="64" y="74" width="38" height="8" rx="3" fill="#60A5FA" />
            <rect x="64" y="94" width="32" height="6" rx="3" fill="#93C5FD" opacity="0.55" />
            <rect x="64" y="110" width="36" height="6" rx="3" fill="#93C5FD" opacity="0.55" />
            <rect x="64" y="126" width="28" height="6" rx="3" fill="#EA580C" />
            {/* Command palette card */}
            <rect x="136" y="76" width="194" height="128" rx="10" fill="#1E293B" stroke="#334155" strokeWidth="1" />
            <rect x="150" y="92" width="166" height="24" rx="5" fill="#0F172A" stroke="#0066CC" strokeWidth="1.2" />
            <text x="160" y="108" fill="#E2E8F0" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              &gt; Yara: Build Plugin
            </text>
            <rect x="150" y="128" width="128" height="8" rx="3" fill="#38BDF8" opacity="0.7" />
            <rect x="150" y="146" width="150" height="8" rx="3" fill="#94A3B8" opacity="0.45" />
            <rect x="150" y="164" width="110" height="8" rx="3" fill="#EA580C" opacity="0.85" />
            <text x="52" y="264" fill="#475569" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {sku} · IDE / CMS SDK
            </text>
          </svg>
        ) : isPaymentApi ? (
          <svg viewBox="0 0 400 300" className="w-full h-full" role="img" aria-label={`Payment and webhook API graphic for ${name}`}>
            <line x1="32" y1="252" x2="368" y2="252" stroke="#B7C7DF" strokeWidth="1" strokeDasharray="3 3" />
            {/* Client -> Gateway -> Ledger nodes */}
            <path d="M 118 150 L 164 150" stroke="#0066CC" strokeWidth="2.5" strokeDasharray="4 3" />
            <path d="M 244 150 L 290 150" stroke="#EA580C" strokeWidth="2.5" />
            <rect x="44" y="108" width="84" height="84" rx="12" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
            <text x="64" y="146" fill="#002B6B" fontSize="11" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
              CLIENT
            </text>
            <text x="62" y="164" fill="#64748B" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              CHECKOUT
            </text>
            <rect x="160" y="92" width="90" height="116" rx="14" fill="#003B8E" />
            <circle cx="205" cy="124" r="12" fill="#EA580C" />
            <text x="176" y="162" fill="#FFFFFF" fontSize="11" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
              GATEWAY
            </text>
            <text x="176" y="180" fill="#BFDBFE" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              ETB / HMAC
            </text>
            <rect x="282" y="108" width="84" height="84" rx="12" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
            <text x="299" y="146" fill="#002B6B" fontSize="11" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
              LEDGER
            </text>
            <text x="298" y="164" fill="#15803D" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              VERIFIED
            </text>
            <text x="48" y="268" fill="#475569" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {sku} · WEBHOOK PIPELINE
            </text>
          </svg>
        ) : (
          (() => {
            const meta = sku.startsWith('YRA-MOB')
              ? {
                  title: 'MOBILE APP SUITE',
                  subtitle: 'ANDROID & IOS · PUSH · OFFLINE SYNC',
                  badge: 'MOBILE',
                  footer: 'NATIVE RELEASE',
                }
              : sku.startsWith('YRA-ECO')
                ? {
                    title: 'ECOMMERCE SUITE',
                    subtitle: 'CHAPA · TELEBIRR · VENDOR PAYOUTS',
                    badge: 'COMMERCE',
                    footer: 'ETB CHECKOUT',
                  }
                : sku.startsWith('YRA-HRMS')
                  ? {
                      title: 'YARA HRMS SUITE',
                      subtitle: 'PAYROLL · TAX · LEAVE · ATTENDANCE',
                      badge: 'HRMS',
                      footer: 'ENTERPRISE HR',
                    }
                  : {
                      title: 'YARA APPLICATION',
                      subtitle: 'FULL-STACK · RBAC · ETB READY',
                      badge: 'PLATFORM',
                      footer: 'MANAGED BUILD',
                    };
            return (
              <svg
                viewBox="0 0 400 300"
                className="w-full h-full"
                role="img"
                aria-label={`${meta.title} graphic for ${name}`}
              >
                <defs>
                  <linearGradient id="yaraPassCard" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#002B6B" />
                    <stop offset="65%" stopColor="#003B8E" />
                    <stop offset="100%" stopColor="#0066CC" />
                  </linearGradient>
                  <linearGradient id="yaraSwoosh" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#EA580C" />
                    <stop offset="100%" stopColor="#F59E0B" />
                  </linearGradient>
                </defs>
                <line x1="36" y1="246" x2="364" y2="246" stroke="#B7C7DF" strokeWidth="1" strokeDasharray="3 3" />
                <line x1="56" y1="42" x2="56" y2="262" stroke="#B7C7DF" strokeWidth="1" strokeDasharray="3 3" />
                <rect x="92" y="64" width="234" height="148" rx="14" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
                <rect x="112" y="84" width="64" height="8" rx="4" fill="#CBD5E1" />
                <rect x="112" y="102" width="120" height="6" rx="3" fill="#E2E8F0" />
                <rect x="68" y="86" width="238" height="152" rx="14" fill="url(#yaraPassCard)" />
                <path
                  d="M 88 210 Q 170 170 288 184"
                  fill="none"
                  stroke="url(#yaraSwoosh)"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <circle cx="286" cy="112" r="14" fill="#FFFFFF" opacity="0.14" />
                <circle cx="286" cy="112" r="5" fill="#EA580C" />
                <text x="90" y="120" fill="#FFFFFF" fontSize="14" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
                  {meta.title}
                </text>
                <text x="90" y="138" fill="#BFDBFE" fontSize="9.5" fontFamily="Plus Jakarta Sans, sans-serif">
                  {meta.subtitle}
                </text>
                <rect x="90" y="156" width="72" height="16" rx="4" fill="#FFFFFF" opacity="0.14" />
                <text x="98" y="167" fill="#FFFFFF" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                  {meta.badge}
                </text>
                <text x="90" y="224" fill="#93C5FD" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                  {sku}
                </text>
                <text x="272" y="258" fill="#475569" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                  {meta.footer}
                </text>
              </svg>
            );
          })()
        )}
      </div>
    );
  }

  if (failed) {
    return (
      <div
        className={`w-full aspect-[4/3] bg-zinc-100 flex flex-col items-center justify-center gap-2 text-zinc-500 p-6 ${className}`}
      >
        <Package className="w-7 h-7 stroke-[1.5]" aria-hidden="true" />
        <span className="text-xs font-medium text-zinc-700 text-center">{name}</span>
      </div>
    );
  }

  return (
    <div className={`w-full aspect-[4/3] bg-zinc-100 overflow-hidden ${className}`}>
      <img
        src={imageUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </div>
  );
}

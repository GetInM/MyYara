import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { StoreNoticeRecord } from '../lib/types';

interface StoreNoticeBannerProps {
  notice: StoreNoticeRecord | null;
  onAction?: (target: NonNullable<StoreNoticeRecord['actionTarget']>) => void;
  onDismiss: () => void;
}

export function StoreNoticeBanner({ notice, onAction, onDismiss }: StoreNoticeBannerProps) {
  if (!notice) return null;

  const toneClasses =
    notice.type === 'success'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
      : notice.type === 'error'
      ? 'bg-red-50 border-red-200 text-red-900'
      : 'bg-blue-50 border-blue-200 text-[#002B6B]';

  const Icon =
    notice.type === 'success'
      ? CheckCircle2
      : notice.type === 'error'
      ? AlertCircle
      : Info;

  return (
    <div
      role={notice.type === 'error' ? 'alert' : 'status'}
      data-testid="woo-store-notice"
      className={`border rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm ${toneClasses}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="font-medium">{notice.text}</span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {notice.actionLabel && notice.actionTarget && onAction && (
          <button
            type="button"
            onClick={() => onAction(notice.actionTarget!)}
            className="text-xs font-semibold underline underline-offset-4 hover:opacity-80 cursor-pointer"
          >
            {notice.actionLabel} →
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss store notice"
          className="p-1 rounded hover:bg-black/5 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

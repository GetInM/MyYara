import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { formatConversationTimestamp, type NotificationRecord } from '../lib/messaging';

interface NotificationBellProps {
  notifications: NotificationRecord[];
  onSelectConversation: (conversationId: string) => void;
  onMarkAllRead: () => void;
  label?: string;
}

export function NotificationBell({
  notifications,
  onSelectConversation,
  onMarkAllRead,
  label = 'Notifications',
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const unreadCount = notifications.filter((n) => !n.readAt).length;

  useEffect(() => {
    if (!open) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutsideClick);
    return () => window.removeEventListener('mousedown', onOutsideClick);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="notification-bell-button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`${label} (${unreadCount} unread)`}
        aria-expanded={open}
        className="relative inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-[#003B8E] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066CC]"
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C2410C] text-white font-mono tabular-nums text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="In-app notifications"
          className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <p className="text-xs font-semibold text-[#002B6B]">
              Notifications ({unreadCount} unread)
            </p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#003B8E] hover:underline cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <p className="p-5 text-xs text-slate-500 text-center">
                No notifications yet. New replies and inquiries appear here in real time.
              </p>
            ) : (
              notifications.slice(0, 15).map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onSelectConversation(note.conversationId);
                  }}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                    !note.readAt ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-950 truncate">
                      {note.title}
                    </p>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {formatConversationTimestamp(note.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{note.body}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

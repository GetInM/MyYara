import { useState } from 'react';
import {
  BellRing,
  Lock,
  PackagePlus,
  Plus,
  Search,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ChatComposer } from '../components/ChatComposer';
import { MessageThreadContent } from '../components/MessageThreadContent';
import {
  formatConversationTimestamp,
  type AttachedProductCard,
  type ConversationRecord,
  type ConversationStatus,
  type ConversationThreadView,
  type QuickReplyTemplate,
  type SenderRole,
} from '../lib/messaging';
import type { ProductPublicView } from '../lib/types';
import type { RealtimeConnectionState } from '../hooks/useRealtimeChat';

interface AdminConversationSummary {
  conversation: ConversationRecord;
  linkedProducts: AttachedProductCard[];
}

interface AdminMessagesInboxProps {
  conversations: AdminConversationSummary[];
  activeThread: ConversationThreadView | null;
  activeConversationId: string | null;
  services: ProductPublicView[];
  quickReplies: QuickReplyTemplate[];
  onlineCustomerIds: string[];
  connectionState: RealtimeConnectionState;
  typingUser: { senderRole: SenderRole; senderName: string } | null;
  authToken: string;
  searchQuery: string;
  statusFilter: 'all' | ConversationStatus;
  unreadOnly: boolean;
  productFilter: string;
  soundEnabled: boolean;
  browserAlertsEnabled: boolean;
  onSearchChange: (q: string) => void;
  onStatusFilterChange: (status: 'all' | ConversationStatus) => void;
  onUnreadOnlyChange: (val: boolean) => void;
  onProductFilterChange: (productId: string) => void;
  onToggleSound: () => void;
  onEnableBrowserAlerts: () => void;
  onSelectConversation: (conversationId: string) => void;
  onSendAdminMessage: (
    conversationId: string,
    payload: {
      text: string;
      attachmentIds: string[];
      attachProductId?: string;
      privateDownload?: { title?: string; url?: string; note?: string };
    }
  ) => Promise<{ ok: boolean; message?: string }>;
  onUpdateStatus: (conversationId: string, status: ConversationStatus) => Promise<void>;
  onAddInternalNote: (conversationId: string, text: string) => Promise<void>;
  onAddQuickReply: (input: { title: string; category: string; body: string }) => Promise<void>;
  onDeleteQuickReply: (id: string) => Promise<void>;
  onTypingChange: (conversationId: string, isTyping: boolean) => void;
}

const STATUS_LABELS: Record<ConversationStatus, string> = {
  open: 'Open',
  pending: 'Pending',
  resolved: 'Resolved',
};

export function AdminMessagesInbox({
  conversations,
  activeThread,
  activeConversationId,
  services,
  quickReplies,
  onlineCustomerIds,
  connectionState,
  typingUser,
  authToken,
  searchQuery,
  statusFilter,
  unreadOnly,
  productFilter,
  soundEnabled,
  browserAlertsEnabled,
  onSearchChange,
  onStatusFilterChange,
  onUnreadOnlyChange,
  onProductFilterChange,
  onToggleSound,
  onEnableBrowserAlerts,
  onSelectConversation,
  onSendAdminMessage,
  onUpdateStatus,
  onAddInternalNote,
  onAddQuickReply,
  onDeleteQuickReply,
  onTypingChange,
}: AdminMessagesInboxProps) {
  const [draftsByConv, setDraftsByConv] = useState<Record<string, string>>({});
  const [noteInput, setNoteInput] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);

  // Send product / private deliverable panel
  const [deliverableOpen, setDeliverableOpen] = useState(false);
  const [selectedOfferProductId, setSelectedOfferProductId] = useState('');
  const [dlTitle, setDlTitle] = useState('');
  const [dlUrl, setDlUrl] = useState('');
  const [dlNote, setDlNote] = useState('');
  const [offerError, setOfferError] = useState<string | null>(null);
  const [offerBusy, setOfferBusy] = useState(false);

  // Quick reply creator
  const [newTplOpen, setNewTplOpen] = useState(false);
  const [tplForm, setTplForm] = useState({ title: '', category: 'Pricing', body: '' });

  const onlineSet = new Set(onlineCustomerIds);

  const handlePushOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;
    setOfferError(null);

    if (!selectedOfferProductId && !dlUrl.trim()) {
      setOfferError('Select a service to share or enter a private download URL.');
      return;
    }

    setOfferBusy(true);
    try {
      const outcome = await onSendAdminMessage(activeThread.conversation.id, {
        text:
          draftsByConv[activeThread.conversation.id]?.trim() ||
          (dlUrl.trim()
            ? `Here is your private deliverable link: ${dlTitle.trim() || 'Download Package'}`
            : 'Sharing this service option for your review:'),
        attachmentIds: [],
        attachProductId: selectedOfferProductId || undefined,
        privateDownload: dlUrl.trim()
          ? { title: dlTitle.trim() || 'Private Deliverable', url: dlUrl.trim(), note: dlNote.trim() }
          : undefined,
      });
      if (!outcome.ok) {
        setOfferError(outcome.message || 'Could not send deliverable.');
        return;
      }
      setDraftsByConv((prev) => ({ ...prev, [activeThread.conversation.id]: '' }));
      setSelectedOfferProductId('');
      setDlTitle('');
      setDlUrl('');
      setDlNote('');
      setDeliverableOpen(false);
    } finally {
      setOfferBusy(false);
    }
  };

  const handleNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !noteInput.trim()) return;
    setNoteBusy(true);
    try {
      await onAddInternalNote(activeThread.conversation.id, noteInput.trim());
      setNoteInput('');
    } finally {
      setNoteBusy(false);
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplForm.title.trim() || !tplForm.body.trim()) return;
    await onAddQuickReply(tplForm);
    setTplForm({ title: '', category: 'Pricing', body: '' });
    setNewTplOpen(false);
  };

  const activeConv = activeThread?.conversation ?? null;
  const isActiveCustomerOnline = activeConv ? onlineSet.has(activeConv.customerId) : false;

  return (
    <div data-testid="admin-messages-inbox" className="space-y-4">
      {/* Search, Filter & Alert Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search conversations"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search customer, email, or text..."
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-xs bg-[#f8f9fa] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
          </div>

          <select
            aria-label="Filter by conversation status"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as 'all' | ConversationStatus)}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-[#f8f9fa] border border-slate-200 rounded-lg"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="pending">Pending</option>
            <option value="resolved">Resolved</option>
          </select>

          <select
            aria-label="Filter by linked product"
            value={productFilter}
            onChange={(e) => onProductFilterChange(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-[#f8f9fa] border border-slate-200 rounded-lg max-w-[200px]"
          >
            <option value="">All Linked Services</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.sku} · {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-pressed={unreadOnly}
            onClick={() => onUnreadOnlyChange(!unreadOnly)}
            className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap ${
              unreadOnly
                ? 'bg-[#003B8E] text-white border-[#003B8E]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Unread Only
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            )}
            <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={onEnableBrowserAlerts}
            className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              browserAlertsEnabled
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-blue-50 text-[#003B8E] border border-blue-200 hover:bg-blue-100'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{browserAlertsEnabled ? 'Browser Alerts Active' : 'Enable Browser Alerts'}</span>
          </button>

          <span className="inline-flex items-center gap-1 text-xs text-slate-500 pl-1">
            {connectionState === 'connected' ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Live</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
                <span>Polling</span>
              </>
            )}
          </span>
        </div>
      </div>

      {/* Main Split Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden min-h-[650px]">
        {/* Left Thread List */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-[#f8f9fa] flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between">
            <p className="text-xs font-bold text-[#002B6B]">
              Customer Inbox ({conversations.length})
            </p>
            <span className="text-[11px] text-slate-500">Sorted by latest</span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-200/80">
            {conversations.length === 0 ? (
              <p className="p-8 text-xs text-slate-500 text-center">
                No conversations match the current filters.
              </p>
            ) : (
              conversations.map(({ conversation: conv, linkedProducts }) => {
                const selected = conv.id === activeConversationId;
                const customerOnline = onlineSet.has(conv.customerId);
                return (
                  <button
                    key={conv.id}
                    type="button"
                    data-testid={`admin-conv-item-${conv.id}`}
                    onClick={() => onSelectConversation(conv.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer space-y-1.5 ${
                      selected ? 'bg-white' : 'hover:bg-white/75'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-xs font-bold text-[#002B6B] truncate">
                        {conv.customerName}
                        {customerOnline ? ' · Online' : ''}
                      </p>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {formatConversationTimestamp(conv.lastMessageAt)}
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-slate-800 truncate">{conv.subject}</p>
                    <p className="text-xs text-slate-600 line-clamp-1">{conv.lastMessagePreview}</p>

                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                      <span
                        className={`font-semibold ${
                          conv.status === 'resolved'
                            ? 'text-emerald-700'
                            : conv.status === 'pending'
                            ? 'text-[#C2410C]'
                            : 'text-[#003B8E]'
                        }`}
                      >
                        {STATUS_LABELS[conv.status]}
                        {linkedProducts.length > 0 ? ` · ${linkedProducts[0].sku}` : ''}
                      </span>

                      {conv.unreadByAdmin > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#C2410C] text-white font-mono tabular-nums text-[10px] font-bold inline-flex items-center justify-center">
                          {conv.unreadByAdmin}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Center + Right Thread & Admin Tools */}
        <div className="lg:col-span-8 flex flex-col min-h-[620px] lg:h-[780px]">
          {!activeThread || !activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2 bg-[#f5f7fa]">
              <p className="text-base font-bold text-[#002B6B]">Select a conversation</p>
              <p className="text-xs text-slate-600 max-w-md">
                View customer profile details, send quick replies, push product offers or deliverable links, and record internal team notes.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header & Status Controls */}
              <div className="shrink-0 px-5 py-3.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-[#002B6B]">{activeConv.customerName}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 truncate">{activeConv.customerEmail}</span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={`font-medium ${
                        isActiveCustomerOnline ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {isActiveCustomerOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {activeConv.isGuest
                      ? 'Guest Chat Session'
                      : activeConv.customerEmailVerified
                      ? 'Verified Account'
                      : 'Registered (Email Pending)'}
                    {activeConv.customerCompany ? ` · ${activeConv.customerCompany}` : ''}
                    {activeConv.customerPhone ? ` · ${activeConv.customerPhone}` : ''}
                  </p>
                </div>

                {/* Status Controls: Open -> Pending -> Resolved */}
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Conversation status"
                    className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
                  >
                    {(['open', 'pending', 'resolved'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        data-testid={`admin-status-${st}`}
                        onClick={() => onUpdateStatus(activeConv.id, st)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          activeConv.status === st
                            ? 'bg-[#003B8E] text-white shadow-sm'
                            : 'text-slate-600 hover:text-[#003B8E]'
                        }`}
                      >
                        {STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    data-testid="admin-send-product-toggle"
                    onClick={() => setDeliverableOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs font-semibold text-[#C2410C] bg-orange-50 border border-orange-200 hover:bg-orange-100 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Send Product / Link</span>
                  </button>
                </div>
              </div>

              {/* Send Product / Deliverable Drawer */}
              {deliverableOpen && (
                <form
                  onSubmit={handlePushOffer}
                  className="bg-orange-50/50 border-b border-orange-200 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#002B6B]">
                      Attach Catalog Service Card or Private Deliverable Link
                    </p>
                    <button
                      type="button"
                      onClick={() => setDeliverableOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  {offerError && <p className="text-xs text-red-700 font-medium">{offerError}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      aria-label="Select service to share"
                      value={selectedOfferProductId}
                      onChange={(e) => setSelectedOfferProductId(e.target.value)}
                      className="min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="">Optional: Attach Service Card...</option>
                      {services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.sku} — {s.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      aria-label="Private deliverable title"
                      value={dlTitle}
                      onChange={(e) => setDlTitle(e.target.value)}
                      placeholder="Deliverable title (e.g. MV3 Extension Zip)"
                      className="min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="url"
                      aria-label="Private download URL"
                      value={dlUrl}
                      onChange={(e) => setDlUrl(e.target.value)}
                      placeholder="https://... private download link (optional)"
                      className="min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      aria-label="Deliverable instructions note"
                      value={dlNote}
                      onChange={(e) => setDlNote(e.target.value)}
                      placeholder="Note / setup instruction (optional)"
                      className="min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={offerBusy}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-4 py-1.5 text-xs font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5 text-orange-300" aria-hidden="true" />
                    <span>{offerBusy ? 'Sending...' : 'Push into Conversation'}</span>
                  </button>
                </form>
              )}

              {/* Messages Stream */}
              <MessageThreadContent
                linkedProducts={activeThread.linkedProducts}
                messages={activeThread.messages}
                viewerRole="admin"
                authToken={authToken}
                typingUser={typingUser}
              />

              {/* Quick-Reply Templates Bar */}
              <div className="border-t border-slate-200 bg-[#f8f9fa] px-4 py-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600">
                    Quick Replies:
                  </span>
                  <button
                    type="button"
                    onClick={() => setNewTplOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#003B8E] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>New Template</span>
                  </button>
                </div>

                {newTplOpen && (
                  <form
                    onSubmit={handleSaveTemplate}
                    className="bg-white border border-slate-200 rounded-lg p-3 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Template title"
                        value={tplForm.title}
                        onChange={(e) => setTplForm({ ...tplForm, title: e.target.value })}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                      <input
                        type="text"
                        placeholder="Category (e.g. Payment)"
                        value={tplForm.category}
                        onChange={(e) => setTplForm({ ...tplForm, category: e.target.value })}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Reply text..."
                      value={tplForm.body}
                      onChange={(e) => setTplForm({ ...tplForm, body: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1 text-xs font-semibold text-white bg-[#003B8E] rounded cursor-pointer"
                    >
                      Save Quick Reply
                    </button>
                  </form>
                )}

                <div className="flex flex-wrap items-center gap-1.5">
                  {quickReplies.map((tpl) => (
                    <div key={tpl.id} className="inline-flex items-center rounded-md border border-slate-200 bg-white">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftsByConv((prev) => ({
                            ...prev,
                            [activeConv.id]: tpl.body,
                          }))
                        }
                        className="px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:text-[#003B8E] cursor-pointer"
                      >
                        {tpl.title}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete quick reply ${tpl.title}`}
                        onClick={() => onDeleteQuickReply(tpl.id)}
                        className="px-1.5 py-1 text-slate-400 hover:text-red-700 border-l border-slate-200 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Admin Composer */}
              <ChatComposer
                conversationId={activeConv.id}
                authToken={authToken}
                draftText={draftsByConv[activeConv.id] ?? ''}
                onDraftChange={(next) =>
                  setDraftsByConv((prev) => ({ ...prev, [activeConv.id]: next }))
                }
                onTypingChange={(typing) => onTypingChange(activeConv.id, typing)}
                onSendMessage={(payload) => onSendAdminMessage(activeConv.id, payload)}
                placeholder="Reply to customer directly inside the platform..."
              />

              {/* Admin-Only Internal Notes */}
              <div className="border-t border-slate-200 bg-slate-50 p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Lock className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
                  <span>Internal Notes (Admin Only — hidden from customer)</span>
                </div>

                <form onSubmit={handleNoteSubmit} className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Add internal note"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Record private pricing margin, SLA notes, or verification status..."
                    className="flex-1 min-h-[36px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={noteBusy || !noteInput.trim()}
                    className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-[#003B8E] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    Save Note
                  </button>
                </form>

                {activeThread.internalNotes && activeThread.internalNotes.length > 0 && (
                  <div className="space-y-1.5 max-h-28 overflow-y-auto">
                    {activeThread.internalNotes.map((note) => (
                      <div
                        key={note.id}
                        className="text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-baseline justify-between gap-3"
                      >
                        <p className="text-slate-800">{note.text}</p>
                        <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                          {note.authorName} · {formatConversationTimestamp(note.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

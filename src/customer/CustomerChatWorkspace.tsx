import { useState } from 'react';
import { MessageSquarePlus, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { ChatComposer } from '../components/ChatComposer';
import { MessageThreadContent } from '../components/MessageThreadContent';
import {
  formatConversationTimestamp,
  type AttachedProductCard,
  type ConversationRecord,
  type ConversationThreadView,
  type SenderRole,
} from '../lib/messaging';
import type { RealtimeConnectionState } from '../hooks/useRealtimeChat';

interface ConversationListItem {
  conversation: ConversationRecord;
  linkedProducts: AttachedProductCard[];
}

interface CustomerChatWorkspaceProps {
  conversations: ConversationListItem[];
  activeThread: ConversationThreadView | null;
  activeConversationId: string | null;
  loadingList: boolean;
  loadingThread: boolean;
  authToken: string;
  adminOnline: boolean;
  connectionState: RealtimeConnectionState;
  typingUser: { senderRole: SenderRole; senderName: string } | null;
  onSelectConversation: (conversationId: string) => void;
  onStartGeneralThread: (subject?: string) => Promise<void>;
  onSendMessage: (
    conversationId: string,
    payload: { text: string; attachmentIds: string[] }
  ) => Promise<{ ok: boolean; message?: string }>;
  onTypingChange: (conversationId: string, isTyping: boolean) => void;
  onInspectProduct: (productId: string) => void;
  onBrowseServices: () => void;
  isGuest?: boolean;
  onRequestFullSignup?: () => void;
}

const STATUS_LABELS: Record<ConversationRecord['status'], string> = {
  open: 'Open',
  pending: 'Pending',
  resolved: 'Resolved',
};

export function CustomerChatWorkspace({
  conversations,
  activeThread,
  activeConversationId,
  loadingList,
  loadingThread,
  authToken,
  adminOnline,
  connectionState,
  typingUser,
  onSelectConversation,
  onStartGeneralThread,
  onSendMessage,
  onTypingChange,
  onInspectProduct,
  onBrowseServices,
  isGuest = false,
  onRequestFullSignup,
}: CustomerChatWorkspaceProps) {
  const [draftsByConv, setDraftsByConv] = useState<Record<string, string>>({});
  const [creatingGeneral, setCreatingGeneral] = useState(false);

  const handleCreateGeneral = async () => {
    setCreatingGeneral(true);
    try {
      await onStartGeneralThread('Contact Us — Direct Inquiry');
    } finally {
      setCreatingGeneral(false);
    }
  };

  return (
    <div
      data-testid="customer-chat-workspace"
      className="grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden min-h-[620px]"
    >
      {/* Left: Conversation List */}
      <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-[#f8f9fa]">
        <div className="p-4 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#002B6B]">Conversations</h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {conversations.length} thread{conversations.length === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            data-testid="new-general-conversation-btn"
            disabled={creatingGeneral}
            onClick={handleCreateGeneral}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <MessageSquarePlus className="w-3.5 h-3.5 text-orange-300" aria-hidden="true" />
            <span>{creatingGeneral ? 'Opening...' : 'Contact Us'}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200/80">
          {loadingList ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 rounded-lg bg-slate-200/70 animate-pulse" />
              ))}
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-sm font-semibold text-[#002B6B]">No conversations yet</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isGuest
                  ? 'Click Contact Us above to message Abdulaziz Alemu directly as a guest.'
                  : 'Click Contact Us above or pick Message Admin on any service card to begin chatting in real time.'}
              </p>
              {isGuest ? (
                onRequestFullSignup && (
                  <button
                    type="button"
                    onClick={onRequestFullSignup}
                    className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-[#003B8E] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
                  >
                    Sign In / Sign Up for Services
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={onBrowseServices}
                  className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-[#003B8E] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  Browse Services
                </button>
              )}
            </div>
          ) : (
            conversations.map(({ conversation: conv, linkedProducts }) => {
              const selected = conv.id === activeConversationId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  data-testid={`customer-conv-item-${conv.id}`}
                  onClick={() => onSelectConversation(conv.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer space-y-1.5 ${
                    selected ? 'bg-white' : 'hover:bg-white/80'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p
                      className={`text-xs font-semibold truncate ${
                        selected ? 'text-[#003B8E]' : 'text-slate-950'
                      }`}
                    >
                      {conv.subject}
                    </p>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {formatConversationTimestamp(conv.lastMessageAt)}
                    </span>
                  </div>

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
                      {linkedProducts.length > 0
                        ? ` · ${linkedProducts.length} service${linkedProducts.length === 1 ? '' : 's'}`
                        : ''}
                    </span>

                    {conv.unreadByCustomer > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#C2410C] text-white font-mono tabular-nums text-[10px] font-bold inline-flex items-center justify-center">
                        {conv.unreadByCustomer}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right: Active Thread */}
      <div className="lg:col-span-8 flex flex-col min-h-[560px] lg:h-[680px]">
        {!activeThread ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 bg-[#f5f7fa]">
            <p className="text-base font-bold text-[#002B6B]">
              {loadingThread ? 'Loading conversation...' : 'Select or Start a Conversation'}
            </p>
            <p className="text-xs text-slate-600 max-w-md leading-relaxed">
              Every message goes straight to Abdulaziz Alemu with file attachment support, typing status, and instant notifications.
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div className="shrink-0 px-5 py-3.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#002B6B] truncate">
                  {activeThread.conversation.subject}
                </h3>
                <p
                  data-testid="admin-presence-label"
                  className="text-xs text-slate-500 flex items-center gap-2 mt-0.5"
                >
                  <span
                    className={`font-medium ${
                      adminOnline ? 'text-emerald-700' : 'text-slate-600'
                    }`}
                  >
                    {adminOnline
                      ? 'Admin Online'
                      : 'Admin Offline — offline replies sent by email'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-600">
                    Status: {STATUS_LABELS[activeThread.conversation.status]}
                  </span>
                </p>
              </div>

              <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 shrink-0">
                {connectionState === 'connected' ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Live</span>
                  </>
                ) : connectionState === 'connecting' ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#003B8E]" aria-hidden="true" />
                    <span>Connecting</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
                    <span>Polling Sync</span>
                  </>
                )}
              </div>
            </div>

            <MessageThreadContent
              linkedProducts={activeThread.linkedProducts}
              messages={activeThread.messages}
              viewerRole="customer"
              authToken={authToken}
              typingUser={typingUser}
              onInspectProduct={onInspectProduct}
            />

            <ChatComposer
              conversationId={activeThread.conversation.id}
              authToken={authToken}
              draftText={draftsByConv[activeThread.conversation.id] ?? ''}
              onDraftChange={(next) =>
                setDraftsByConv((prev) => ({
                  ...prev,
                  [activeThread.conversation.id]: next,
                }))
              }
              onTypingChange={(typing) => onTypingChange(activeThread.conversation.id, typing)}
              onSendMessage={(payload) =>
                onSendMessage(activeThread.conversation.id, payload)
              }
            />
          </>
        )}
      </div>
    </div>
  );
}

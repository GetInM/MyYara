import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  Download,
  ExternalLink,
  FileText,
  Package,
} from 'lucide-react';
import { formatCurrency } from '../lib/inventory';
import {
  formatConversationTimestamp,
  formatFileSize,
  type AttachedProductCard,
  type MessageAttachment,
  type MessageRecord,
  type SenderRole,
} from '../lib/messaging';

function AuthorizedAttachmentView({
  attachment,
  authToken,
  isSelf,
}: {
  attachment: MessageAttachment;
  authToken: string;
  isSelf: boolean;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const isImage = attachment.mimeType === 'image/jpeg' || attachment.mimeType === 'image/png';

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (!isImage || !authToken) return;
    fetch(attachment.url, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch(() => {
        // Fallback to download button
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachment.url, authToken, isImage]);

  const handleDownload = async () => {
    const res = await fetch(attachment.url, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = attachment.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      className={`mt-2 rounded-lg border p-2.5 text-xs ${
        isSelf
          ? 'bg-white/10 border-white/20 text-white'
          : 'bg-slate-50 border-slate-200 text-slate-800'
      }`}
    >
      {isImage && blobUrl && (
        <img
          src={blobUrl}
          alt={attachment.filename}
          referrerPolicy="no-referrer"
          className="max-h-56 w-auto rounded-md object-contain mb-2 bg-white"
        />
      )}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate font-medium">{attachment.filename}</span>
          <span className="opacity-75 tabular-nums shrink-0">
            {formatFileSize(attachment.sizeBytes)}
          </span>
        </div>
        <button
          type="button"
          onClick={handleDownload}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded font-medium cursor-pointer shrink-0 ${
            isSelf
              ? 'bg-white/20 hover:bg-white/30 text-white'
              : 'bg-white border border-slate-200 hover:bg-blue-50 text-[#003B8E]'
          }`}
        >
          <Download className="w-3 h-3" aria-hidden="true" />
          <span>Save</span>
        </button>
      </div>
    </div>
  );
}

interface MessageThreadContentProps {
  linkedProducts: AttachedProductCard[];
  messages: MessageRecord[];
  viewerRole: SenderRole;
  authToken: string;
  typingUser: { senderRole: SenderRole; senderName: string } | null;
  onInspectProduct?: (productId: string) => void;
}

export function MessageThreadContent({
  linkedProducts,
  messages,
  viewerRole,
  authToken,
  typingUser,
  onInspectProduct,
}: MessageThreadContentProps) {
  const streamRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (streamRef.current) {
      streamRef.current.scrollTop = streamRef.current.scrollHeight;
    }
  }, [messages.length, typingUser]);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#f5f7fa]">
      {/* Linked Product Cards pinned at top of thread */}
      {linkedProducts.length > 0 && (
        <div
          data-testid="thread-linked-products"
          className="shrink-0 bg-white border-b border-slate-200 px-4 py-3 space-y-2"
        >
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Linked Services ({linkedProducts.length})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {linkedProducts.map((prod) => (
              <div
                key={prod.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-[#f8f9fa] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    {prod.sku} · {prod.category}
                  </p>
                  <p className="text-xs font-semibold text-[#002B6B] truncate">{prod.name}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono tabular-nums text-xs font-semibold text-[#C2410C]">
                    {formatCurrency(prod.priceCents)}
                  </p>
                  {onInspectProduct && (
                    <button
                      type="button"
                      onClick={() => onInspectProduct(prod.id)}
                      className="text-[11px] font-medium text-[#003B8E] hover:underline cursor-pointer"
                    >
                      View &amp; Book
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Scrollable Message Stream */}
      <div ref={streamRef} className="flex-1 min-h-[260px] overflow-y-auto p-4 sm:p-5 space-y-3.5">
        {messages.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-1.5 my-6 max-w-md mx-auto">
            <p className="text-sm font-semibold text-[#002B6B]">Thread Ready</p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Send your first message below with details, screenshots, or technical specs (JPG, PNG, PDF up to 5 MB).
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isSelf = msg.senderRole === viewerRole;
            return (
              <div
                key={msg.id}
                data-testid={`chat-message-${msg.id}`}
                className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 border ${
                    isSelf
                      ? 'bg-[#003B8E] text-white border-[#002B6B]'
                      : 'bg-white text-slate-900 border-slate-200'
                  }`}
                >
                  <div
                    className={`flex items-center justify-between gap-4 text-[11px] mb-1 ${
                      isSelf ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    <span className="font-semibold">{msg.senderName}</span>
                    <span className="tabular-nums">
                      {formatConversationTimestamp(msg.createdAt)}
                    </span>
                  </div>

                  {msg.text && (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
                    </p>
                  )}

                  {msg.attachments.map((att) => (
                    <AuthorizedAttachmentView
                      key={att.id}
                      attachment={att}
                      authToken={authToken}
                      isSelf={isSelf}
                    />
                  ))}

                  {msg.attachedProduct && (
                    <div
                      className={`mt-2.5 rounded-xl border p-3 space-y-1.5 ${
                        isSelf
                          ? 'bg-white text-slate-900 border-blue-200'
                          : 'bg-[#f8f9fa] text-slate-900 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#003B8E]">
                        <Package className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Recommended Service · {msg.attachedProduct.sku}</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="text-xs font-bold text-slate-950">
                          {msg.attachedProduct.name}
                        </p>
                        <span className="font-mono tabular-nums text-xs font-semibold text-[#C2410C] shrink-0">
                          {formatCurrency(msg.attachedProduct.priceCents)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">{msg.attachedProduct.tagline}</p>
                      {onInspectProduct && (
                        <button
                          type="button"
                          onClick={() => onInspectProduct(msg.attachedProduct!.id)}
                          className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#003B8E] hover:underline cursor-pointer"
                        >
                          Reserve Sprint Slot →
                        </button>
                      )}
                    </div>
                  )}

                  {msg.privateDownload && (
                    <div className="mt-2.5 rounded-xl border border-orange-200 bg-orange-50 text-slate-900 p-3 space-y-1">
                      <p className="text-[11px] font-semibold text-[#C2410C]">
                        Private Deliverable Link
                      </p>
                      <p className="text-xs font-bold">{msg.privateDownload.title}</p>
                      {msg.privateDownload.note && (
                        <p className="text-xs text-slate-600">{msg.privateDownload.note}</p>
                      )}
                      <a
                        href={msg.privateDownload.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003B8E] hover:underline pt-0.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open Deliverable</span>
                      </a>
                    </div>
                  )}

                  {isSelf && (
                    <div className="mt-1.5 flex items-center justify-end gap-1 text-[10px] text-blue-100 tabular-nums">
                      {msg.readAt ? (
                        <>
                          <CheckCheck className="w-3.5 h-3.5 text-orange-300" aria-hidden="true" />
                          <span>Read</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delivered</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {typingUser && typingUser.senderRole !== viewerRole && (
          <p
            data-testid="typing-indicator"
            className="text-xs text-slate-500 italic px-1"
          >
            {typingUser.senderName} is typing...
          </p>
        )}
      </div>
    </div>
  );
}

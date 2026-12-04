import { useEffect, useRef, useState } from 'react';
import { FileText, Paperclip, Send, Smile, X } from 'lucide-react';
import {
  MAX_ATTACHMENT_BYTES,
  formatFileSize,
  type MessageAttachment,
} from '../lib/messaging';

const QUICK_EMOJIS = ['👋', '👍', '🙏', '✅', '🚀', '💻', '📱', '📄', '💡', '⭐', '🎉', '⚡'];

interface ChatComposerProps {
  conversationId: string;
  authToken: string;
  draftText: string;
  onDraftChange: (text: string) => void;
  onTypingChange?: (isTyping: boolean) => void;
  onSendMessage: (payload: {
    text: string;
    attachmentIds: string[];
  }) => Promise<{ ok: boolean; message?: string }>;
  placeholder?: string;
  disabled?: boolean;
}

export function ChatComposer({
  conversationId,
  authToken,
  draftText,
  onDraftChange,
  onTypingChange,
  onSendMessage,
  placeholder = 'Write a message, attach a screenshot or PDF (max 5 MB)...',
  disabled = false,
}: ChatComposerProps) {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<MessageAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    setPendingAttachments([]);
    setError(null);
  }, [conversationId]);

  const handleTextUpdate = (next: string) => {
    onDraftChange(next);
    if (onTypingChange) {
      onTypingChange(next.trim().length > 0);
      if (typingTimeoutRef.current !== null) {
        window.clearTimeout(typingTimeoutRef.current);
      }
      if (next.trim().length > 0) {
        typingTimeoutRef.current = window.setTimeout(() => {
          onTypingChange(false);
        }, 2200);
      }
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);

    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError('File exceeds the 5 MB maximum attachment size.');
      return;
    }

    const allowedExt = /\.(jpe?g|png|pdf)$/i.test(file.name);
    const allowedMime = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'].includes(
      file.type
    );
    if (!allowedExt && !allowedMime) {
      setError('Only JPG, PNG, and PDF files are supported.');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('conversationId', conversationId);
      formData.append('file', file);

      const res = await fetch('/api/attachments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.attachment) {
        setError(data.message || 'Could not upload file.');
        return;
      }
      setPendingAttachments((prev) => [...prev, data.attachment]);
    } catch {
      setError('Network error while uploading attachment.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sending || uploading || disabled) return;
    const text = draftText.trim();
    const attachmentIds = pendingAttachments.map((a) => a.id);
    if (!text && attachmentIds.length === 0) {
      setError('Enter a message or attach a file before sending.');
      return;
    }

    setError(null);
    setSending(true);
    onTypingChange?.(false);
    try {
      const outcome = await onSendMessage({ text, attachmentIds });
      if (!outcome.ok) {
        setError(outcome.message || 'Unable to send message.');
        return;
      }
      onDraftChange('');
      setPendingAttachments([]);
      setEmojiOpen(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white p-4 space-y-3">
      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
        >
          {error}
        </p>
      )}

      {pendingAttachments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {pendingAttachments.map((att) => (
            <div
              key={att.id}
              className="inline-flex items-center gap-2 bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700"
            >
              <FileText className="w-3.5 h-3.5 text-[#003B8E]" aria-hidden="true" />
              <span className="max-w-[160px] truncate">{att.filename}</span>
              <span className="text-slate-400 tabular-nums">{formatFileSize(att.sizeBytes)}</span>
              <button
                type="button"
                aria-label={`Remove ${att.filename}`}
                onClick={() =>
                  setPendingAttachments((prev) => prev.filter((item) => item.id !== att.id))
                }
                className="text-slate-500 hover:text-red-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="relative flex flex-col sm:flex-row sm:items-end gap-2.5">
        <div className="flex-1 space-y-2">
          <label htmlFor={`composer-${conversationId}`} className="sr-only">
            Message input
          </label>
          <textarea
            id={`composer-${conversationId}`}
            rows={2}
            disabled={disabled || sending}
            value={draftText}
            onChange={(e) => handleTextUpdate(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={placeholder}
            className="w-full px-3.5 py-2.5 text-sm bg-[#f8f9fa] border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0066CC] focus:bg-white resize-none"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEmojiOpen((v) => !v)}
              aria-label="Insert emoji"
              aria-expanded={emojiOpen}
              className="w-10 h-10 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-[#003B8E] flex items-center justify-center cursor-pointer"
            >
              <Smile className="w-4 h-4" aria-hidden="true" />
            </button>

            {emojiOpen && (
              <div
                role="dialog"
                aria-label="Emoji picker"
                className="absolute bottom-12 left-0 z-30 bg-white border border-slate-200 rounded-xl shadow-lg p-2 grid grid-cols-6 gap-1 w-56"
              >
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      handleTextUpdate(`${draftText}${emoji}`);
                      setEmojiOpen(false);
                    }}
                    className="h-8 rounded-md hover:bg-slate-100 text-base flex items-center justify-center cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading || disabled}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach JPG, PNG, or PDF (max 5 MB)"
              className="w-10 h-10 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-[#003B8E] flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <Paperclip className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="submit"
            data-testid="chat-send-button"
            disabled={sending || uploading || disabled}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-4 h-4 text-orange-300" aria-hidden="true" />
            <span>{uploading ? 'Uploading...' : sending ? 'Sending...' : 'Send'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}

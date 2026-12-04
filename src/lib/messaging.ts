import type { ProductCategory } from './types';

export type ConversationStatus = 'open' | 'pending' | 'resolved';
export type SenderRole = 'customer' | 'admin';

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'application/pdf',
]);

export interface MessageAttachment {
  id: string;
  conversationId: string;
  filename: string;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  sizeBytes: number;
  url: string;
  uploadedAt: number;
}

export interface AttachedProductCard {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  priceCents: number;
  imageUrl: string | null;
  availableStock: number;
  tagline: string;
}

export interface PrivateDownloadLink {
  title: string;
  url: string;
  note?: string;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  senderRole: SenderRole;
  senderName: string;
  text: string;
  attachments: MessageAttachment[];
  attachedProduct?: AttachedProductCard;
  privateDownload?: PrivateDownloadLink;
  createdAt: number;
  deliveredAt: number;
  readAt?: number;
}

export interface InternalNoteRecord {
  id: string;
  conversationId: string;
  authorName: string;
  text: string;
  createdAt: number;
}

export interface ConversationRecord {
  id: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  customerCompany?: string;
  isGuest: boolean;
  customerEmailVerified: boolean;
  subject: string;
  status: ConversationStatus;
  productIds: string[];
  unreadByCustomer: number;
  unreadByAdmin: number;
  lastMessageAt: number;
  lastMessagePreview: string;
  createdAt: number;
  updatedAt: number;
}

export interface ConversationThreadView {
  conversation: ConversationRecord;
  linkedProducts: AttachedProductCard[];
  messages: MessageRecord[];
  internalNotes?: InternalNoteRecord[]; // Admin only
}

export interface NotificationRecord {
  id: string;
  recipientRole: SenderRole;
  recipientId: string;
  conversationId: string;
  title: string;
  body: string;
  readAt?: number;
  createdAt: number;
}

export interface QuickReplyTemplate {
  id: string;
  title: string;
  category: string;
  body: string;
}

export function sanitizeMessageText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // Strip null bytes & unsafe ASCII control chars (keep newline \n and tab \t)
  const cleanedControls = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  // Neutralize raw script/style HTML tag patterns while leaving plain text & emojis untouched
  const withoutHtmlTags = cleanedControls.replace(/<\/?(script|iframe|object|embed|style|svg|math)[^>]*>/gi, '');
  return withoutHtmlTags.trim().slice(0, 4000);
}

export function sanitizeSingleLine(raw: unknown, maxLen: number = 120): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function validateSafeDownloadUrl(
  rawUrl: unknown
): { ok: true; url: string } | { ok: false; message: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, message: 'Provide a valid download or deliverable URL.' };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) {
      return { ok: false, message: 'Protocol-relative URLs are not allowed.' };
    }
    return { ok: true, url: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, message: 'Only http:// or https:// links are allowed.' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, message: 'Enter a valid URL starting with https://.' };
  }
}

export function detectAllowedFileSignature(
  buffer: Uint8Array,
  declaredMimeType: string,
  originalFilename: string
):
  | { ok: true; ext: 'jpg' | 'png' | 'pdf'; mimeType: 'image/jpeg' | 'image/png' | 'application/pdf' }
  | { ok: false; message: string } {
  if (!buffer || buffer.length === 0) {
    return { ok: false, message: 'Uploaded file is empty.' };
  }
  if (buffer.length > MAX_ATTACHMENT_BYTES) {
    return { ok: false, message: 'File exceeds the 5 MB attachment limit.' };
  }

  const lowerName = (originalFilename || '').toLowerCase();
  const isJpegSig = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPngSig =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isPdfSig =
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d;

  if (
    isJpegSig &&
    (declaredMimeType === 'image/jpeg' || declaredMimeType === 'image/jpg' || /\.(jpe?g)$/.test(lowerName))
  ) {
    return { ok: true, ext: 'jpg', mimeType: 'image/jpeg' };
  }

  if (isPngSig && (declaredMimeType === 'image/png' || lowerName.endsWith('.png'))) {
    return { ok: true, ext: 'png', mimeType: 'image/png' };
  }

  if (isPdfSig && (declaredMimeType === 'application/pdf' || lowerName.endsWith('.pdf'))) {
    return { ok: true, ext: 'pdf', mimeType: 'application/pdf' };
  }

  return {
    ok: false,
    message: 'Only genuine JPG, PNG, or PDF files (up to 5 MB) are permitted.',
  };
}

export class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  public check(key: string, now: number = Date.now()): { allowed: boolean; retryAfterMs: number } {
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > cutoff);
    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? now;
      this.hits.set(key, recent);
      return {
        allowed: false,
        retryAfterMs: Math.max(250, oldest + this.windowMs - now),
      };
    }
    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true, retryAfterMs: 0 };
  }
}

export function formatConversationTimestamp(ts: number, now: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  const d = new Date(ts);
  const n = new Date(now);
  if (
    d.getFullYear() === n.getFullYear() &&
    d.getMonth() === n.getMonth() &&
    d.getDate() === n.getDate()
  ) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

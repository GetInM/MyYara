import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PublicUser } from '../lib/auth';
import {
  detectAllowedFileSignature,
  sanitizeMessageText,
  sanitizeSingleLine,
  validateSafeDownloadUrl,
  type AttachedProductCard,
  type ConversationRecord,
  type ConversationStatus,
  type ConversationThreadView,
  type InternalNoteRecord,
  type MessageAttachment,
  type MessageRecord,
  type NotificationRecord,
  type PrivateDownloadLink,
  type QuickReplyTemplate,
  type SenderRole,
} from '../lib/messaging';
import { inventoryStore } from './store';

interface StoredAttachmentMeta extends MessageAttachment {
  storedFilename: string;
}

interface MessagingStoreState {
  conversations: ConversationRecord[];
  messages: MessageRecord[];
  internalNotes: InternalNoteRecord[];
  attachments: Record<string, StoredAttachmentMeta>;
  notifications: NotificationRecord[];
  quickReplies: QuickReplyTemplate[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const MESSAGING_FILE = path.resolve(DATA_DIR, 'messaging.json');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

const DEFAULT_QUICK_REPLIES: QuickReplyTemplate[] = [
  {
    id: 'qr_price',
    title: 'ETB Pricing & Scope Breakdown',
    category: 'Pricing',
    body: 'Thanks for reaching out! Based on your requirements, this deliverable is priced in ETB with full source code, deployment setup, and 30-day warranty included. Let me know if you want to reserve a sprint slot.',
  },
  {
    id: 'qr_payment',
    title: 'Payment & Checkout Instructions',
    category: 'Payment',
    body: 'You can reserve your sprint slot directly via our tokenized ETB checkout in the Bag, or confirm bank transfer / Telebirr settlement once we finalize the deliverable scope here.',
  },
  {
    id: 'qr_delivery',
    title: 'Delivery & Onboarding Timeline',
    category: 'Delivery',
    body: 'Once confirmed, sprint kickoff starts within 24 business hours. We provide staging access mid-sprint and deliver the production bundle + handover documentation on completion.',
  },
  {
    id: 'qr_seller',
    title: 'Seller Listing Evaluation',
    category: 'Seller Desk',
    body: 'We reviewed your product pitch for this category. Please share a live demo link, screenshots, or technical summary PDF (up to 5 MB) right here so we can finalize your ETB listing price.',
  },
];

function buildPreviewText(params: {
  text: string;
  attachments?: MessageAttachment[];
  attachedProduct?: AttachedProductCard;
  privateDownload?: PrivateDownloadLink;
}): string {
  if (params.text) {
    return params.text.length > 90 ? `${params.text.slice(0, 87)}...` : params.text;
  }
  if (params.privateDownload) {
    return `Sent deliverable: ${params.privateDownload.title}`;
  }
  if (params.attachedProduct) {
    return `Shared service: ${params.attachedProduct.name}`;
  }
  if (params.attachments && params.attachments.length > 0) {
    return `Sent attachment: ${params.attachments[0].filename}`;
  }
  return 'Updated conversation';
}

class MessagingStore {
  private state: MessagingStoreState;

  constructor() {
    this.state = this.loadState();
  }

  private loadState(): MessagingStoreState {
    try {
      if (MESSAGING_FILE.startsWith(DATA_DIR + path.sep) && fs.existsSync(MESSAGING_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(MESSAGING_FILE, 'utf-8')) as MessagingStoreState;
        if (parsed && Array.isArray(parsed.conversations) && Array.isArray(parsed.messages)) {
          return {
            conversations: parsed.conversations,
            messages: parsed.messages,
            internalNotes: Array.isArray(parsed.internalNotes) ? parsed.internalNotes : [],
            attachments: parsed.attachments ?? {},
            notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
            quickReplies:
              Array.isArray(parsed.quickReplies) && parsed.quickReplies.length > 0
                ? parsed.quickReplies
                : DEFAULT_QUICK_REPLIES.map((q) => ({ ...q })),
          };
        }
      }
    } catch {
      // Fall back to fresh store
    }
    return {
      conversations: [],
      messages: [],
      internalNotes: [],
      attachments: {},
      notifications: [],
      quickReplies: DEFAULT_QUICK_REPLIES.map((q) => ({ ...q })),
    };
  }

  private persistState(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = path.resolve(DATA_DIR, `messaging.${process.pid}.tmp`);
      if (!tmp.startsWith(DATA_DIR + path.sep) || !MESSAGING_FILE.startsWith(DATA_DIR + path.sep)) {
        return;
      }
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf-8');
      fs.renameSync(tmp, MESSAGING_FILE);
    } catch {
      // Non-fatal persistence
    }
  }

  private resolveLinkedProducts(productIds: string[]): AttachedProductCard[] {
    const out: AttachedProductCard[] = [];
    for (const id of productIds) {
      const summary = inventoryStore.getProductSummary(id);
      if (summary) out.push(summary);
    }
    return out;
  }

  public getConversationById(conversationId: string): ConversationRecord | null {
    return this.state.conversations.find((c) => c.id === conversationId) ?? null;
  }

  public syncCustomerMetadata(user: PublicUser): void {
    let changed = false;
    for (const conv of this.state.conversations) {
      if (conv.customerId === user.id) {
        conv.customerName = user.fullName;
        conv.customerEmail = user.email;
        conv.customerPhone = user.phone;
        conv.customerCompany = user.company;
        conv.isGuest = Boolean(user.isGuest);
        conv.customerEmailVerified = Boolean(user.emailVerified);
        changed = true;
      }
    }
    if (changed) this.persistState();
  }

  public createOrFindConversation(params: {
    customer: PublicUser;
    subject?: string;
    productId?: string;
    initialText?: string;
    attachmentIds?: string[];
    forceNew?: boolean;
  }): {
    ok: true;
    created: boolean;
    thread: ConversationThreadView;
    initialMessage?: MessageRecord;
  } | { ok: false; status: number; message: string } {
    const { customer, productId, forceNew } = params;
    const productSummary = productId ? inventoryStore.getProductSummary(productId) : null;
    if (productId && !productSummary) {
      return { ok: false, status: 404, message: 'Selected service or product was not found.' };
    }

    const now = Date.now();

    // Reuse an active thread for this customer + product if one is open/pending unless forceNew
    if (!forceNew && productSummary) {
      const existing = this.state.conversations.find(
        (c) =>
          c.customerId === customer.id &&
          c.status !== 'resolved' &&
          c.productIds.includes(productSummary.id)
      );
      if (existing) {
        const cleanInitial = sanitizeMessageText(params.initialText ?? '');
        let initialMessage: MessageRecord | undefined;
        if (cleanInitial || (params.attachmentIds && params.attachmentIds.length > 0)) {
          const msgRes = this.addMessage({
            conversationId: existing.id,
            senderRole: 'customer',
            senderName: customer.fullName,
            senderCustomerId: customer.id,
            text: cleanInitial,
            attachmentIds: params.attachmentIds,
          });
          if (msgRes.ok) initialMessage = msgRes.message;
        }
        const thread = this.getThreadForCustomer(existing.id, customer.id)!;
        return { ok: true, created: false, thread, initialMessage };
      }
    }

    const cleanSubject =
      sanitizeSingleLine(params.subject, 100) ||
      (productSummary ? `Inquiry: ${productSummary.name}` : 'General Inquiry — Yara Technologies');

    const convId = `conv_${crypto.randomBytes(6).toString('hex')}`;
    const conv: ConversationRecord = {
      id: convId,
      customerId: customer.id,
      customerName: customer.fullName,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      customerCompany: customer.company,
      isGuest: Boolean(customer.isGuest),
      customerEmailVerified: Boolean(customer.emailVerified),
      subject: cleanSubject,
      status: 'open',
      productIds: productSummary ? [productSummary.id] : [],
      unreadByCustomer: 0,
      unreadByAdmin: 0,
      lastMessageAt: now,
      lastMessagePreview: productSummary
        ? `Started conversation about ${productSummary.name}`
        : 'Started general conversation',
      createdAt: now,
      updatedAt: now,
    };

    this.state.conversations.unshift(conv);

    let initialMessage: MessageRecord | undefined;
    const cleanText = sanitizeMessageText(params.initialText ?? '');
    if (cleanText || (params.attachmentIds && params.attachmentIds.length > 0)) {
      const added = this.addMessage({
        conversationId: conv.id,
        senderRole: 'customer',
        senderName: customer.fullName,
        senderCustomerId: customer.id,
        text: cleanText,
        attachmentIds: params.attachmentIds,
      });
      if (added.ok) {
        initialMessage = added.message;
      }
    } else {
      conv.unreadByAdmin = 1;
      this.persistState();
    }

    const thread = this.getThreadForCustomer(conv.id, customer.id)!;
    return { ok: true, created: true, thread, initialMessage };
  }

  public addMessage(params: {
    conversationId: string;
    senderRole: SenderRole;
    senderName: string;
    senderCustomerId?: string;
    text?: string;
    attachmentIds?: string[];
    attachProductId?: string;
    privateDownload?: { title?: string; url?: string; note?: string };
  }):
    | {
        ok: true;
        message: MessageRecord;
        conversation: ConversationRecord;
        linkedProducts: AttachedProductCard[];
      }
    | { ok: false; status: number; message: string } {
    const conv = this.state.conversations.find((c) => c.id === params.conversationId);
    if (!conv) {
      return { ok: false, status: 404, message: 'Conversation not found.' };
    }
    if (params.senderRole === 'customer' && conv.customerId !== params.senderCustomerId) {
      return { ok: false, status: 403, message: 'You can only send messages in your own conversations.' };
    }

    const cleanText = sanitizeMessageText(params.text ?? '');
    const attachments: MessageAttachment[] = [];
    for (const attId of params.attachmentIds ?? []) {
      const meta = this.state.attachments[attId];
      if (meta && meta.conversationId === conv.id) {
        attachments.push({
          id: meta.id,
          conversationId: meta.conversationId,
          filename: meta.filename,
          mimeType: meta.mimeType,
          sizeBytes: meta.sizeBytes,
          url: meta.url,
          uploadedAt: meta.uploadedAt,
        });
      }
    }

    let attachedProduct: AttachedProductCard | undefined;
    if (params.attachProductId) {
      if (params.senderRole !== 'admin') {
        return { ok: false, status: 403, message: 'Only admin can push product offers.' };
      }
      const summary = inventoryStore.getProductSummary(params.attachProductId);
      if (!summary) {
        return { ok: false, status: 404, message: 'Selected service/product not found.' };
      }
      attachedProduct = summary;
      if (!conv.productIds.includes(summary.id)) {
        conv.productIds.push(summary.id);
      }
    }

    let privateDownload: PrivateDownloadLink | undefined;
    if (params.privateDownload && (params.privateDownload.url || params.privateDownload.title)) {
      if (params.senderRole !== 'admin') {
        return { ok: false, status: 403, message: 'Only admin can send private deliverable links.' };
      }
      const title = sanitizeSingleLine(params.privateDownload.title, 90) || 'Private Deliverable Link';
      const urlCheck = validateSafeDownloadUrl(params.privateDownload.url);
      if (!urlCheck.ok) {
        return { ok: false, status: 400, message: urlCheck.message };
      }
      const note = sanitizeSingleLine(params.privateDownload.note, 200) || undefined;
      privateDownload = { title, url: urlCheck.url, note };
    }

    if (!cleanText && attachments.length === 0 && !attachedProduct && !privateDownload) {
      return {
        ok: false,
        status: 400,
        message: 'Enter a message or attach a file before sending.',
      };
    }

    const now = Date.now();
    const message: MessageRecord = {
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      conversationId: conv.id,
      senderRole: params.senderRole,
      senderName: sanitizeSingleLine(params.senderName, 80) || (params.senderRole === 'admin' ? 'Abdulaziz Alemu' : 'Customer'),
      text: cleanText,
      attachments,
      attachedProduct,
      privateDownload,
      createdAt: now,
      deliveredAt: now,
    };

    this.state.messages.push(message);
    conv.lastMessageAt = now;
    conv.updatedAt = now;
    conv.lastMessagePreview = buildPreviewText({
      text: cleanText,
      attachments,
      attachedProduct,
      privateDownload,
    });

    if (params.senderRole === 'customer') {
      conv.unreadByAdmin += 1;
      if (conv.status === 'resolved') {
        conv.status = 'open';
      }
    } else {
      conv.unreadByCustomer += 1;
      if (conv.status === 'open') {
        conv.status = 'pending';
      }
    }

    this.persistState();
    return {
      ok: true,
      message,
      conversation: { ...conv },
      linkedProducts: this.resolveLinkedProducts(conv.productIds),
    };
  }

  public markConversationRead(params: {
    conversationId: string;
    readerRole: SenderRole;
    customerId?: string;
  }): { ok: true; readAt: number; conversation: ConversationRecord } | { ok: false; status: number } {
    const conv = this.state.conversations.find((c) => c.id === params.conversationId);
    if (!conv) return { ok: false, status: 404 };
    if (params.readerRole === 'customer' && conv.customerId !== params.customerId) {
      return { ok: false, status: 403 };
    }

    const now = Date.now();
    const targetSenderRole: SenderRole = params.readerRole === 'admin' ? 'customer' : 'admin';
    for (const msg of this.state.messages) {
      if (msg.conversationId === conv.id && msg.senderRole === targetSenderRole && !msg.readAt) {
        msg.readAt = now;
      }
    }

    if (params.readerRole === 'admin') {
      conv.unreadByAdmin = 0;
    } else {
      conv.unreadByCustomer = 0;
    }

    this.persistState();
    return { ok: true, readAt: now, conversation: { ...conv } };
  }

  public updateConversationAdmin(params: {
    conversationId: string;
    status?: ConversationStatus;
    attachProductId?: string;
  }):
    | { ok: true; conversation: ConversationRecord; linkedProducts: AttachedProductCard[] }
    | { ok: false; status: number; message: string } {
    const conv = this.state.conversations.find((c) => c.id === params.conversationId);
    if (!conv) return { ok: false, status: 404, message: 'Conversation not found.' };

    if (params.status) {
      conv.status = params.status;
    }
    if (params.attachProductId) {
      const prod = inventoryStore.getProductSummary(params.attachProductId);
      if (!prod) return { ok: false, status: 404, message: 'Product not found.' };
      if (!conv.productIds.includes(prod.id)) {
        conv.productIds.push(prod.id);
      }
    }
    conv.updatedAt = Date.now();
    this.persistState();
    return {
      ok: true,
      conversation: { ...conv },
      linkedProducts: this.resolveLinkedProducts(conv.productIds),
    };
  }

  public addInternalNote(params: {
    conversationId: string;
    authorName: string;
    text: string;
  }): { ok: true; note: InternalNoteRecord } | { ok: false; status: number; message: string } {
    const conv = this.state.conversations.find((c) => c.id === params.conversationId);
    if (!conv) return { ok: false, status: 404, message: 'Conversation not found.' };
    const clean = sanitizeMessageText(params.text);
    if (!clean) return { ok: false, status: 400, message: 'Internal note cannot be empty.' };

    const note: InternalNoteRecord = {
      id: `note_${crypto.randomBytes(6).toString('hex')}`,
      conversationId: conv.id,
      authorName: sanitizeSingleLine(params.authorName, 80) || 'Admin',
      text: clean,
      createdAt: Date.now(),
    };
    this.state.internalNotes.unshift(note);
    this.persistState();
    return { ok: true, note };
  }

  public listConversationsForCustomer(customerId: string): Array<{
    conversation: ConversationRecord;
    linkedProducts: AttachedProductCard[];
  }> {
    return this.state.conversations
      .filter((c) => c.customerId === customerId)
      .sort((a, b) => b.lastMessageAt - a.lastMessageAt)
      .map((conv) => ({
        conversation: { ...conv },
        linkedProducts: this.resolveLinkedProducts(conv.productIds),
      }));
  }

  public getThreadForCustomer(conversationId: string, customerId: string): ConversationThreadView | null {
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv || conv.customerId !== customerId) return null;
    const messages = this.state.messages
      .filter((m) => m.conversationId === conv.id)
      .sort((a, b) => a.createdAt - b.createdAt);
    return {
      conversation: { ...conv },
      linkedProducts: this.resolveLinkedProducts(conv.productIds),
      messages,
      // Explicitly omit internalNotes for customers
    };
  }

  public listConversationsForAdmin(filters?: {
    search?: string;
    status?: string;
    unreadOnly?: boolean;
    productId?: string;
  }): Array<{
    conversation: ConversationRecord;
    linkedProducts: AttachedProductCard[];
  }> {
    const q = (filters?.search ?? '').trim().toLowerCase();
    const status = filters?.status;
    const unreadOnly = Boolean(filters?.unreadOnly);
    const productId = filters?.productId?.trim();

    return this.state.conversations
      .filter((c) => {
        if (status && status !== 'all' && c.status !== status) return false;
        if (unreadOnly && c.unreadByAdmin === 0) return false;
        if (productId && !c.productIds.includes(productId)) return false;
        if (q) {
          const matchesConv =
            c.customerName.toLowerCase().includes(q) ||
            c.customerEmail.toLowerCase().includes(q) ||
            c.subject.toLowerCase().includes(q) ||
            c.lastMessagePreview.toLowerCase().includes(q);
          if (matchesConv) return true;
          const hasMsgMatch = this.state.messages.some(
            (m) => m.conversationId === c.id && m.text.toLowerCase().includes(q)
          );
          if (!hasMsgMatch) return false;
        }
        return true;
      })
      .sort((a, b) => b.lastMessageAt - a.lastMessageAt)
      .map((conv) => ({
        conversation: { ...conv },
        linkedProducts: this.resolveLinkedProducts(conv.productIds),
      }));
  }

  public getThreadForAdmin(conversationId: string): ConversationThreadView | null {
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) return null;
    const messages = this.state.messages
      .filter((m) => m.conversationId === conv.id)
      .sort((a, b) => a.createdAt - b.createdAt);
    const internalNotes = this.state.internalNotes
      .filter((n) => n.conversationId === conv.id)
      .sort((a, b) => b.createdAt - a.createdAt);
    return {
      conversation: { ...conv },
      linkedProducts: this.resolveLinkedProducts(conv.productIds),
      messages,
      internalNotes,
    };
  }

  public getAdminUnreadTotal(): number {
    return this.state.conversations.reduce((sum, c) => sum + c.unreadByAdmin, 0);
  }

  public getCustomerUnreadTotal(customerId: string): number {
    return this.state.conversations
      .filter((c) => c.customerId === customerId)
      .reduce((sum, c) => sum + c.unreadByCustomer, 0);
  }

  public saveAttachment(params: {
    conversationId: string;
    user: PublicUser;
    buffer: Buffer;
    mimeType: string;
    originalFilename: string;
  }): { ok: true; attachment: MessageAttachment } | { ok: false; status: number; message: string } {
    const conv = this.state.conversations.find((c) => c.id === params.conversationId);
    if (!conv) return { ok: false, status: 404, message: 'Conversation not found.' };
    if (params.user.role !== 'admin' && conv.customerId !== params.user.id) {
      return { ok: false, status: 403, message: 'Cannot upload to another customer conversation.' };
    }

    const sig = detectAllowedFileSignature(
      params.buffer,
      params.mimeType,
      params.originalFilename
    );
    if (!sig.ok) {
      return { ok: false, status: 400, message: sig.message };
    }

    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }

    const id = `att_${crypto.randomBytes(8).toString('hex')}`;
    const storedFilename = `${id}.${sig.ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, storedFilename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      return { ok: false, status: 400, message: 'Invalid storage path.' };
    }

    fs.writeFileSync(targetPath, params.buffer);

    const safeDisplayName =
      path.basename(params.originalFilename || `file.${sig.ext}`).replace(/[^\w.\- ]+/g, '_').slice(0, 80) ||
      `attachment.${sig.ext}`;

    const meta: StoredAttachmentMeta = {
      id,
      conversationId: conv.id,
      filename: safeDisplayName,
      mimeType: sig.mimeType,
      sizeBytes: params.buffer.length,
      url: `/api/attachments/${id}`,
      uploadedAt: Date.now(),
      storedFilename,
    };

    this.state.attachments[id] = meta;
    this.persistState();

    return {
      ok: true,
      attachment: {
        id: meta.id,
        conversationId: meta.conversationId,
        filename: meta.filename,
        mimeType: meta.mimeType,
        sizeBytes: meta.sizeBytes,
        url: meta.url,
        uploadedAt: meta.uploadedAt,
      },
    };
  }

  public getAttachmentFileForUser(
    attachmentId: string,
    user: PublicUser
  ):
    | { ok: true; filePath: string; meta: StoredAttachmentMeta }
    | { ok: false; status: number; message: string } {
    const meta = this.state.attachments[attachmentId];
    if (!meta) return { ok: false, status: 404, message: 'Attachment not found.' };

    const conv = this.state.conversations.find((c) => c.id === meta.conversationId);
    if (!conv) return { ok: false, status: 404, message: 'Conversation not found.' };
    if (user.role !== 'admin' && conv.customerId !== user.id) {
      return { ok: false, status: 403, message: 'Forbidden.' };
    }

    const filePath = path.resolve(UPLOADS_DIR, meta.storedFilename);
    if (!filePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
      return { ok: false, status: 404, message: 'Attachment binary missing.' };
    }

    return { ok: true, filePath, meta };
  }

  public addNotification(params: {
    recipientRole: SenderRole;
    recipientId: string;
    conversationId: string;
    title: string;
    body: string;
  }): NotificationRecord {
    const note: NotificationRecord = {
      id: `ntf_${crypto.randomBytes(6).toString('hex')}`,
      recipientRole: params.recipientRole,
      recipientId: params.recipientId,
      conversationId: params.conversationId,
      title: sanitizeSingleLine(params.title, 90),
      body: sanitizeSingleLine(params.body, 160),
      createdAt: Date.now(),
    };
    this.state.notifications.unshift(note);
    if (this.state.notifications.length > 250) {
      this.state.notifications = this.state.notifications.slice(0, 250);
    }
    this.persistState();
    return note;
  }

  public listNotifications(recipientRole: SenderRole, recipientId: string): NotificationRecord[] {
    return this.state.notifications
      .filter((n) => n.recipientRole === recipientRole && n.recipientId === recipientId)
      .slice(0, 30);
  }

  public markNotificationsRead(recipientRole: SenderRole, recipientId: string): void {
    const now = Date.now();
    let changed = false;
    for (const n of this.state.notifications) {
      if (n.recipientRole === recipientRole && n.recipientId === recipientId && !n.readAt) {
        n.readAt = now;
        changed = true;
      }
    }
    if (changed) this.persistState();
  }

  public listQuickReplies(): QuickReplyTemplate[] {
    return [...this.state.quickReplies];
  }

  public addQuickReply(input: {
    title?: string;
    category?: string;
    body?: string;
  }): { ok: true; template: QuickReplyTemplate } | { ok: false; message: string } {
    const title = sanitizeSingleLine(input.title, 70);
    const category = sanitizeSingleLine(input.category, 30) || 'General';
    const body = sanitizeMessageText(input.body);
    if (title.length < 3 || body.length < 8) {
      return { ok: false, message: 'Template title (3+ chars) and message body (8+ chars) are required.' };
    }
    const template: QuickReplyTemplate = {
      id: `qr_${crypto.randomBytes(5).toString('hex')}`,
      title,
      category,
      body,
    };
    this.state.quickReplies.unshift(template);
    this.persistState();
    return { ok: true, template };
  }

  public deleteQuickReply(id: string): boolean {
    const before = this.state.quickReplies.length;
    this.state.quickReplies = this.state.quickReplies.filter((q) => q.id !== id);
    if (this.state.quickReplies.length !== before) {
      this.persistState();
      return true;
    }
    return false;
  }
}

export const messagingStore = new MessagingStore();

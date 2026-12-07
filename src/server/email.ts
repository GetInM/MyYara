import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type EmailKind =
  | 'verification'
  | 'sms_verification'
  | 'whatsapp_verification'
  | 'magic_link'
  | 'password_reset'
  | 'admin_alert'
  | 'customer_offline_reply';

export interface EmailOutboxEntry {
  id: string;
  to: string;
  subject: string;
  text: string;
  kind: EmailKind;
  conversationId?: string;
  actionUrl?: string;
  deliveryStatus:
    | 'sent_via_resend'
    | 'sent_via_twilio_sms'
    | 'sent_via_twilio_whatsapp'
    | 'logged_local_outbox';
  createdAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const OUTBOX_FILE = path.resolve(DATA_DIR, 'email-outbox.json');
const ALERT_COOLDOWN_MS = 5 * 60 * 1000; // 5-minute throttle per conversation

class EmailService {
  private outbox: EmailOutboxEntry[];
  private adminAlertCooldowns = new Map<string, number>();
  private customerAlertCooldowns = new Map<string, number>();

  constructor() {
    this.outbox = this.loadOutbox();
  }

  private loadOutbox(): EmailOutboxEntry[] {
    try {
      if (OUTBOX_FILE.startsWith(DATA_DIR + path.sep) && fs.existsSync(OUTBOX_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(OUTBOX_FILE, 'utf-8'));
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore corrupt outbox
    }
    return [];
  }

  private persistOutbox(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = path.resolve(DATA_DIR, `email-outbox.${process.pid}.tmp`);
      if (!tmp.startsWith(DATA_DIR + path.sep) || !OUTBOX_FILE.startsWith(DATA_DIR + path.sep)) {
        return;
      }
      // Keep latest 200 entries
      const bounded = this.outbox.slice(0, 200);
      fs.writeFileSync(tmp, JSON.stringify(bounded, null, 2), 'utf-8');
      fs.renameSync(tmp, OUTBOX_FILE);
    } catch {
      // Non-fatal persistence
    }
  }

  public isLiveMailConfigured(): boolean {
    return Boolean(process.env.RESEND_API_KEY?.trim());
  }

  public isLiveSmsConfigured(): boolean {
    return Boolean(
      process.env.TWILIO_ACCOUNT_SID?.trim() &&
        process.env.TWILIO_AUTH_TOKEN?.trim() &&
        process.env.TWILIO_SMS_FROM?.trim()
    );
  }

  public isLiveWhatsAppConfigured(): boolean {
    return Boolean(
      process.env.TWILIO_ACCOUNT_SID?.trim() &&
        process.env.TWILIO_AUTH_TOKEN?.trim() &&
        process.env.TWILIO_WHATSAPP_FROM?.trim()
    );
  }

  public isChannelConfigured(method: 'email' | 'sms' | 'whatsapp'): boolean {
    if (method === 'sms') return this.isLiveSmsConfigured();
    if (method === 'whatsapp') return this.isLiveWhatsAppConfigured();
    return this.isLiveMailConfigured();
  }

  public getAdminNotifyEmail(): string {
    return process.env.ADMIN_NOTIFY_EMAIL?.trim() || 'abdulazizalemu0@gmail.com';
  }

  private async dispatchEmail(params: {
    to: string;
    subject: string;
    text: string;
    kind: EmailKind;
    conversationId?: string;
    actionUrl?: string;
  }): Promise<EmailOutboxEntry> {
    const resendKey = process.env.RESEND_API_KEY?.trim();
    const mailFrom = process.env.MAIL_FROM?.trim() || 'Yara Technologies <noreply@yara-tech.local>';
    let deliveryStatus: EmailOutboxEntry['deliveryStatus'] = 'logged_local_outbox';

    if (resendKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from: mailFrom,
            to: [params.to],
            subject: params.subject,
            text: params.text,
          }),
        });
        if (res.ok) {
          deliveryStatus = 'sent_via_resend';
        }
      } catch {
        // Fallback to local outbox audit log
      }
    }

    const entry: EmailOutboxEntry = {
      id: `eml_${crypto.randomBytes(6).toString('hex')}`,
      to: params.to,
      subject: params.subject,
      text: params.text,
      kind: params.kind,
      conversationId: params.conversationId,
      actionUrl: params.actionUrl,
      deliveryStatus,
      createdAt: Date.now(),
    };

    this.outbox.unshift(entry);
    this.persistOutbox();
    console.info(`[Yara Mail] (${deliveryStatus}) -> ${params.to} | ${params.subject}`);
    return entry;
  }

  public async sendEmailVerification(params: {
    to: string;
    fullName: string;
    verifyUrl: string;
  }): Promise<EmailOutboxEntry> {
    return this.dispatchEmail({
      to: params.to,
      subject: 'Verify your Yara Technologies email address',
      text: `Hi ${params.fullName},\n\nConfirm your email address to verify your Yara Technologies account:\n${params.verifyUrl}\n\nThis link expires in 24 hours.`,
      kind: 'verification',
      actionUrl: params.verifyUrl,
    });
  }

  public async sendOtpVerification(params: {
    channel: 'sms' | 'whatsapp';
    toPhone: string;
    customerEmail: string;
    fullName: string;
    code: string;
  }): Promise<EmailOutboxEntry> {
    const label = params.channel === 'whatsapp' ? 'WhatsApp' : 'SMS';
    const body = `Hi ${params.fullName}, your Yara Technologies verification code is ${params.code}. It expires in 10 minutes.`;
    let deliveryStatus: EmailOutboxEntry['deliveryStatus'] = 'logged_local_outbox';

    const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const token = process.env.TWILIO_AUTH_TOKEN?.trim();
    const fromNumber =
      params.channel === 'whatsapp'
        ? process.env.TWILIO_WHATSAPP_FROM?.trim()
        : process.env.TWILIO_SMS_FROM?.trim();

    if (sid && token && fromNumber) {
      const formattedTo =
        params.channel === 'whatsapp'
          ? params.toPhone.startsWith('whatsapp:')
            ? params.toPhone
            : `whatsapp:${params.toPhone}`
          : params.toPhone;
      const formattedFrom =
        params.channel === 'whatsapp'
          ? fromNumber.startsWith('whatsapp:')
            ? fromNumber
            : `whatsapp:${fromNumber}`
          : fromNumber;
      try {
        const res = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
            },
            body: new URLSearchParams({
              To: formattedTo,
              From: formattedFrom,
              Body: body,
            }).toString(),
          }
        );
        if (res.ok) {
          deliveryStatus =
            params.channel === 'whatsapp' ? 'sent_via_twilio_whatsapp' : 'sent_via_twilio_sms';
        }
      } catch {
        // Fallback to local outbox audit log
      }
    }

    const entry: EmailOutboxEntry = {
      id: `otp_${crypto.randomBytes(6).toString('hex')}`,
      to: `${params.toPhone} (${params.customerEmail})`,
      subject: `[${label} Verification] Yara Technologies OTP`,
      text: body,
      kind: params.channel === 'whatsapp' ? 'whatsapp_verification' : 'sms_verification',
      deliveryStatus,
      createdAt: Date.now(),
    };

    this.outbox.unshift(entry);
    this.persistOutbox();
    console.info(`[Yara ${label}] (${deliveryStatus}) -> ${params.toPhone} | OTP dispatched`);
    return entry;
  }

  public async sendMagicLink(params: {
    to: string;
    fullName: string;
    magicUrl: string;
  }): Promise<EmailOutboxEntry> {
    return this.dispatchEmail({
      to: params.to,
      subject: 'Your Yara Technologies sign-in link',
      text: `Hi ${params.fullName},\n\nUse this one-time sign-in link to access your Yara Technologies conversations and account:\n${params.magicUrl}\n\nThis link expires in 15 minutes.`,
      kind: 'magic_link',
      actionUrl: params.magicUrl,
    });
  }

  public async sendPasswordReset(params: {
    to: string;
    fullName: string;
    resetUrl: string;
  }): Promise<EmailOutboxEntry> {
    return this.dispatchEmail({
      to: params.to,
      subject: 'Reset your Yara Technologies password',
      text: `Hi ${params.fullName},\n\nReset your password using the link below:\n${params.resetUrl}\n\nThis link expires in 30 minutes.`,
      kind: 'password_reset',
      actionUrl: params.resetUrl,
    });
  }

  public async notifyAdminNewActivity(params: {
    conversationId: string;
    customerName: string;
    customerEmail: string;
    subject: string;
    preview: string;
    isNewConversation: boolean;
  }): Promise<{ sent: boolean; throttled: boolean }> {
    const now = Date.now();
    const lastSent = this.adminAlertCooldowns.get(params.conversationId) ?? 0;
    if (!params.isNewConversation && now - lastSent < ALERT_COOLDOWN_MS) {
      return { sent: false, throttled: true };
    }
    this.adminAlertCooldowns.set(params.conversationId, now);

    const adminEmail = this.getAdminNotifyEmail();
    const prefix = params.isNewConversation ? 'New conversation' : 'New customer message';
    await this.dispatchEmail({
      to: adminEmail,
      subject: `[Yara Inbox] ${prefix} from ${params.customerName}`,
      text: `${prefix} on thread ${params.conversationId} (${params.subject})\nFrom: ${params.customerName} <${params.customerEmail}>\n\n"${params.preview}"\n\nOpen /admin to reply directly inside the platform.`,
      kind: 'admin_alert',
      conversationId: params.conversationId,
    });
    return { sent: true, throttled: false };
  }

  public async notifyCustomerOfflineReply(params: {
    conversationId: string;
    customerEmail: string;
    customerName: string;
    subject: string;
    preview: string;
    accountUrl: string;
  }): Promise<{ sent: boolean; throttled: boolean }> {
    const now = Date.now();
    const lastSent = this.customerAlertCooldowns.get(params.conversationId) ?? 0;
    if (now - lastSent < ALERT_COOLDOWN_MS) {
      return { sent: false, throttled: true };
    }
    this.customerAlertCooldowns.set(params.conversationId, now);

    await this.dispatchEmail({
      to: params.customerEmail,
      subject: `New reply from Yara Technologies (${params.subject})`,
      text: `Hi ${params.customerName},\n\nAbdulaziz Alemu replied to your conversation:\n"${params.preview}"\n\nContinue the conversation inside your account:\n${params.accountUrl}`,
      kind: 'customer_offline_reply',
      conversationId: params.conversationId,
      actionUrl: params.accountUrl,
    });
    return { sent: true, throttled: false };
  }

  public getAdminOutbox(): EmailOutboxEntry[] {
    return [...this.outbox];
  }
}

export const emailService = new EmailService();

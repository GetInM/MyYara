# Yara Technologies Platform Setup Guide

Yara Technologies is a full-stack ETB service-provider platform featuring real-time sprint slot reservations, tokenized checkout, separate Customer (`/account`) and Admin (`/admin`) portals, and real-time in-platform customer ↔ admin messaging over Socket.IO with automatic polling fallback.

---

## 1. Environment Variables

Configure environment variables in your Secrets manager or local `.env` (never commit secrets; `.env.example` lists all keys):

```bash
# Optional static admin bootstrap secret (otherwise claim once in /admin UI)
ADMIN_PASSCODE=

# Recommended in production for persistent HMAC-SHA256 bearer session tokens across restarts
AUTH_SESSION_SECRET=

# Optional Resend API configuration for live transactional emails
# (Verification, Magic Links, Password Reset, Throttled Admin/Customer Notifications)
RESEND_API_KEY=
MAIL_FROM=Yara Technologies <no-reply@yara.et>
ADMIN_NOTIFY_EMAIL=abdulazizalemu0@gmail.com

# Public origin URL used in verification, magic-link, and chat deep links
APP_URL=http://localhost:3000
```

> **Local Preview Mode**: If `RESEND_API_KEY` is omitted, outbound verification links, magic links, password reset links, and chat alerts are logged to `.data/email-outbox.json` and viewable inside `/admin -> Email Outbox`.

---

## 2. Installing Dependencies & Running Locally

```bash
npm install
npm run dev
```

- Starts the Express + Socket.IO server paired with Vite middleware on port **3000** (`http://localhost:3000`).
- Production build & server start:

```bash
npm run build
npm start
```

---

## 3. Architecture & Data Storage

Runtime state is persisted atomically under `.data/` (created automatically):

- `.data/auth.json` — Customer accounts (registered + guest chat sessions), single-owner admin account, PBKDF2 password hashes, SHA-256 verification/magic/reset tokens.
- `.data/store.json` — Service catalog (ETB pricing, sprint capacities), active 10-minute reservation holds, and confirmed bookings.
- `.data/messaging.json` — `Conversation`, `Message`, `MessageAttachment` metadata, `InternalNote` (admin-only), `Notification`, `QuickReplyTemplate`.
- `.data/uploads/` — Validated attachment binaries (max **5 MB**; allowed types: **JPG**, **PNG**, **PDF**, verified by magic-byte signature on upload and served strictly through authorized bearer endpoints).
- `.data/email-outbox.json` — Outbound email log when `RESEND_API_KEY` is unset.

---

## 4. Real-Time Messaging & Security Highlights

- **Customer Authentication (`/account`)**: Email + password registration/login, passwordless Email Magic Links, Email Verification, Password Reset, and instant **Guest Chat** (Name + Email with secure server-signed bearer session token).
- **In-Platform Threads**: Clicking **Message admin** on any service card opens `/account` with that service card attached to a dedicated conversation thread. Clicking **Contact us** opens a general inquiry thread.
- **Socket.IO + Polling Fallback**: Authenticated Socket.IO connections deliver instant messages, typing indicators, online/offline presence, and sent/delivered/read receipts. Clients automatically fall back to 6-second REST polling if WebSockets are unavailable.
- **Admin Inbox (`/admin`)**: Full inbox with search, filters (status, unread, linked service), customer presence, quick-reply templates CRUD, admin-only internal notes, status lifecycle (`Open -> Pending -> Resolved`), **"Send product / private deliverable link"**, unread counters, audio alert, and browser notifications.
- **Throttled Email Alerts**: Admin notifications and offline customer reply alerts use a 5-minute per-conversation cooldown to avoid inbox spam.
- **Strict Authorization**: Every REST endpoint and Socket.IO event verifies HMAC-signed bearer tokens and enforces `conversation.customerId === customer.id` for customers and `role === 'admin'` for admin actions. Message content is sanitized against XSS, and sliding-window rate limits guard auth, messaging, and uploads.

---

## 5. Verification Tests

Run pure-logic authentication and messaging unit tests:

```bash
npx tsx --test src/lib/*.test.ts
```

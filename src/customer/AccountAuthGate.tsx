import { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Mail,
  MessageSquare,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  validateCustomerSignupInput,
  validateGuestChatInput,
  validateLoginInput,
  validateMagicLinkInput,
  validatePasswordResetConfirmInput,
  type PublicUser,
} from '../lib/auth';
import type { ProductPublicView } from '../lib/types';

interface AccountAuthGateProps {
  pendingProduct: ProductPublicView | null;
  pendingGeneralContact: boolean;
  resetTokenFromUrl: string | null;
  onAuthSuccess: (user: PublicUser, token: string) => void;
  onClearUrlTokens?: () => void;
}

type AuthTab = 'guest' | 'login' | 'signup' | 'magic' | 'reset';

export function AccountAuthGate({
  pendingProduct,
  pendingGeneralContact,
  resetTokenFromUrl,
  onAuthSuccess,
  onClearUrlTokens,
}: AccountAuthGateProps) {
  const [tab, setTab] = useState<AuthTab>(() =>
    resetTokenFromUrl
      ? 'reset'
      : pendingProduct || pendingGeneralContact
      ? 'guest'
      : 'signup'
  );

  const [guestForm, setGuestForm] = useState({ fullName: '', email: '' });
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [signupForm, setSignupForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    company: '',
    password: '',
  });
  const [magicEmail, setMagicEmail] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetConfirmForm, setResetConfirmForm] = useState({
    token: resetTokenFromUrl ?? '',
    newPassword: '',
  });

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setFieldErrors({});
    setStatusError(null);
    setStatusSuccess(null);
  };

  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    setStatusSuccess(null);
    const errs = validateGuestChatInput(guestForm);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatusError('Enter your name and email to start chatting.');
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const res = await fetch('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(guestForm),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        if (data.errors) setFieldErrors(data.errors);
        setStatusError(data.message || 'Could not start guest session.');
        return;
      }
      onAuthSuccess(data.user, data.token);
    } catch {
      setStatusError('Network error while starting guest chat.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    setStatusSuccess(null);
    const errs = validateLoginInput(loginForm);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatusError('Enter your registered email and password.');
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginForm),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        if (data.errors) setFieldErrors(data.errors);
        setStatusError(data.message || 'Invalid email or password.');
        return;
      }
      onAuthSuccess(data.user, data.token);
    } catch {
      setStatusError('Network error while signing in.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    setStatusSuccess(null);
    const errs = validateCustomerSignupInput(signupForm);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatusError('Please fix the highlighted registration fields.');
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(signupForm),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        if (data.errors) setFieldErrors(data.errors);
        setStatusError(data.message || 'Unable to register customer account.');
        return;
      }
      onAuthSuccess(data.user, data.token);
    } catch {
      setStatusError('Network error while creating account.');
    } finally {
      setBusy(false);
    }
  };

  const handleMagicLinkRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    setStatusSuccess(null);
    const errs = validateMagicLinkInput({ email: magicEmail });
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const res = await fetch('/api/auth/magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: magicEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusError(data.message || 'Unable to send magic link.');
        return;
      }
      setStatusSuccess(
        data.liveMailConfigured
          ? 'Sign-in magic link sent. Check your inbox and open the link to sign in.'
          : 'Magic link dispatched to the server email log (configure RESEND_API_KEY for live email delivery, or inspect the Email Outbox inside Admin).'
      );
    } catch {
      setStatusError('Network error while sending magic link.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPasswordRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    setStatusSuccess(null);
    const errs = validateMagicLinkInput({ email: resetEmail });
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusError(data.message || 'Could not request password reset.');
        return;
      }
      setStatusSuccess(
        data.liveMailConfigured
          ? 'Password reset link sent to your email.'
          : 'Password reset link logged on the server email outbox.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    setStatusSuccess(null);
    const errs = validatePasswordResetConfirmInput(resetConfirmForm);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resetConfirmForm),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        setStatusError(data.message || 'Invalid or expired reset token.');
        return;
      }
      onClearUrlTokens?.();
      onAuthSuccess(data.user, data.token);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left context panel */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
        <p className="text-xs font-semibold text-[#C2410C]">
          Yara Direct Messaging &amp; Account Portal
        </p>
        <h2 className="text-2xl font-bold text-[#002B6B] leading-tight text-balance">
          {pendingProduct
            ? `Message admin about ${pendingProduct.name}`
            : 'Talk directly to Abdulaziz Alemu inside the platform.'}
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Start an instant guest conversation with just your name and email, or create a verified customer account to keep full message history, attachments, and ETB sprint bookings.
        </p>

        <ul className="space-y-3 text-sm text-slate-600 pt-2">
          <li className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#003B8E] shrink-0 mt-0.5" aria-hidden="true" />
            <span>Real-time chat with typing indicators, file attachments, and read receipts.</span>
          </li>
          <li className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#003B8E] shrink-0 mt-0.5" aria-hidden="true" />
            <span>Sign in via password, one-time magic link, or instant guest session.</span>
          </li>
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" aria-hidden="true" />
            <span>Conversations are isolated to your account and secured with signed tokens.</span>
          </li>
        </ul>
      </div>

      {/* Right auth options card */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            data-testid="auth-tab-guest"
            onClick={() => switchTab('guest')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'guest'
                ? 'bg-[#003B8E] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#003B8E]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Guest Chat</span>
          </button>
          <button
            type="button"
            data-testid="customer-signup-tab"
            onClick={() => switchTab('signup')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'signup'
                ? 'bg-[#003B8E] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#003B8E]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Up</span>
          </button>
          <button
            type="button"
            data-testid="customer-login-tab"
            onClick={() => switchTab('login')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'login'
                ? 'bg-[#003B8E] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#003B8E]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            data-testid="auth-tab-magic"
            onClick={() => switchTab('magic')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'magic'
                ? 'bg-[#003B8E] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#003B8E]'
            }`}
          >
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Magic Link</span>
          </button>
          <button
            type="button"
            data-testid="auth-tab-reset"
            onClick={() => switchTab('reset')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'reset'
                ? 'bg-[#003B8E] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#003B8E]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Password</span>
          </button>
        </div>

        {statusError && (
          <div
            role="alert"
            className="text-sm font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
          >
            {statusError}
          </div>
        )}

        {statusSuccess && (
          <div
            role="status"
            className="text-sm font-medium text-[#002B6B] bg-blue-50 border border-blue-200 rounded-lg px-4 py-3"
          >
            {statusSuccess}
          </div>
        )}

        {tab === 'guest' && (
          <form onSubmit={handleGuestSubmit} noValidate className="space-y-4">
            <p className="text-xs text-slate-600">
              Start messaging admin right away using your name and email. A secure session token keeps your thread private.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="guest-name" className="block text-xs font-medium text-slate-700">
                  Your Name
                </label>
                <input
                  id="guest-name"
                  type="text"
                  value={guestForm.fullName}
                  onChange={(e) => setGuestForm({ ...guestForm, fullName: e.target.value })}
                  placeholder="Dawit Bekele"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.fullName && (
                  <p className="text-xs text-red-700">{fieldErrors.fullName}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <label htmlFor="guest-email" className="block text-xs font-medium text-slate-700">
                  Email Address
                </label>
                <input
                  id="guest-email"
                  type="email"
                  value={guestForm.email}
                  onChange={(e) => setGuestForm({ ...guestForm, email: e.target.value })}
                  placeholder="dawit@company.et"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.email && (
                  <p className="text-xs text-red-700">{fieldErrors.email}</p>
                )}
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-6 py-2.5 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Starting Guest Session...' : 'Start Direct Chat'}
            </button>
          </form>
        )}

        {tab === 'signup' && (
          <form onSubmit={handleSignup} noValidate className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="signup-fullName" className="block text-xs font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  id="signup-fullName"
                  type="text"
                  required
                  value={signupForm.fullName}
                  onChange={(e) => setSignupForm({ ...signupForm, fullName: e.target.value })}
                  placeholder="Hanna Girma"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.fullName && (
                  <p className="text-xs text-red-700">{fieldErrors.fullName}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <label htmlFor="signup-email" className="block text-xs font-medium text-slate-700">
                  Email Address
                </label>
                <input
                  id="signup-email"
                  type="email"
                  required
                  value={signupForm.email}
                  onChange={(e) => setSignupForm({ ...signupForm, email: e.target.value })}
                  placeholder="hanna@company.et"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.email && (
                  <p className="text-xs text-red-700">{fieldErrors.email}</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="signup-phone" className="block text-xs font-medium text-slate-700">
                  Phone Number (optional)
                </label>
                <input
                  id="signup-phone"
                  type="tel"
                  value={signupForm.phone}
                  onChange={(e) => setSignupForm({ ...signupForm, phone: e.target.value })}
                  placeholder="+251911223344"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.phone && (
                  <p className="text-xs text-red-700">{fieldErrors.phone}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <label htmlFor="signup-company" className="block text-xs font-medium text-slate-700">
                  Company / Studio (optional)
                </label>
                <input
                  id="signup-company"
                  type="text"
                  value={signupForm.company}
                  onChange={(e) => setSignupForm({ ...signupForm, company: e.target.value })}
                  placeholder="Addis Digital PLC"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="signup-password" className="block text-xs font-medium text-slate-700">
                Password (minimum 8 characters)
              </label>
              <input
                id="signup-password"
                type="password"
                required
                value={signupForm.password}
                onChange={(e) => setSignupForm({ ...signupForm, password: e.target.value })}
                placeholder="Create a strong password"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
              />
              {fieldErrors.password && (
                <p className="text-xs text-red-700">{fieldErrors.password}</p>
              )}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-6 py-2.5 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Creating Account...' : 'Create Customer Account'}
            </button>
          </form>
        )}

        {tab === 'login' && (
          <form onSubmit={handleLogin} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="block text-xs font-medium text-slate-700">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={loginForm.email}
                onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                placeholder="hanna@company.et"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
              />
              {fieldErrors.email && (
                <p className="text-xs text-red-700">{fieldErrors.email}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                placeholder="Enter your password"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
              />
              {fieldErrors.password && (
                <p className="text-xs text-red-700">{fieldErrors.password}</p>
              )}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-6 py-2.5 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Signing In...' : 'Sign In to Account'}
            </button>
          </form>
        )}

        {tab === 'magic' && (
          <form onSubmit={handleMagicLinkRequest} noValidate className="space-y-4">
            <p className="text-xs text-slate-600">
              Receive a one-time 15-minute sign-in link via email—no password needed.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="magic-email" className="block text-xs font-medium text-slate-700">
                Email Address
              </label>
              <input
                id="magic-email"
                type="email"
                required
                value={magicEmail}
                onChange={(e) => setMagicEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
              />
              {fieldErrors.email && (
                <p className="text-xs text-red-700">{fieldErrors.email}</p>
              )}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-6 py-2.5 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Sending Link...' : 'Send Sign-In Magic Link'}
            </button>
          </form>
        )}

        {tab === 'reset' && (
          <div className="space-y-6">
            <form onSubmit={handleForgotPasswordRequest} noValidate className="space-y-3">
              <p className="text-xs font-semibold text-[#002B6B]">1. Request Password Reset Link</p>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="reset-email"
                  type="email"
                  aria-label="Account email for password reset"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="Registered email address"
                  className="flex-1 min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#003B8E] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Send Reset Email
                </button>
              </div>
              {fieldErrors.email && <p className="text-xs text-red-700">{fieldErrors.email}</p>}
            </form>

            <form
              onSubmit={handleConfirmReset}
              noValidate
              className="space-y-3 pt-4 border-t border-slate-100"
            >
              <p className="text-xs font-semibold text-[#002B6B]">
                2. Confirm Reset with Token
              </p>
              <input
                type="text"
                aria-label="Password reset token"
                value={resetConfirmForm.token}
                onChange={(e) =>
                  setResetConfirmForm({ ...resetConfirmForm, token: e.target.value })
                }
                placeholder="Paste reset token from email link"
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
              {fieldErrors.token && <p className="text-xs text-red-700">{fieldErrors.token}</p>}
              <input
                type="password"
                aria-label="New password"
                value={resetConfirmForm.newPassword}
                onChange={(e) =>
                  setResetConfirmForm({ ...resetConfirmForm, newPassword: e.target.value })
                }
                placeholder="New password (minimum 8 characters)"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
              {fieldErrors.newPassword && (
                <p className="text-xs text-red-700">{fieldErrors.newPassword}</p>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[42px] px-5 py-2 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg cursor-pointer disabled:opacity-60"
              >
                Update Password &amp; Sign In
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

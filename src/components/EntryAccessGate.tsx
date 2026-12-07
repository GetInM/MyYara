import { useEffect, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import {
  validateAdminClaimInput,
  validateCustomerSignupInput,
  validateGuestChatInput,
  validateLoginInput,
  validateMagicLinkInput,
  validatePasswordResetConfirmInput,
  type PublicUser,
} from '../lib/auth';

type EntryRole = 'customer' | 'admin' | 'guest';
type FormView = 'login' | 'signup' | 'magic' | 'reset' | 'guest' | 'admin-setup';

interface AdminStatusResponse {
  envConfigured: boolean;
  adminClaimed: boolean;
}

interface EntryAccessGateProps {
  initialRole?: EntryRole;
  resetTokenFromUrl: string | null;
  onAuthSuccess: (user: PublicUser, token: string, initialGuestMessage?: string) => void;
  onClearUrlTokens?: () => void;
  onClose?: () => void;
  inline?: boolean;
}

export function EntryAccessGate({
  initialRole = 'customer',
  resetTokenFromUrl,
  onAuthSuccess,
  onClearUrlTokens,
  onClose,
  inline = false,
}: EntryAccessGateProps) {
  const [view, setView] = useState<FormView>(() => {
    if (resetTokenFromUrl) return 'reset';
    if (initialRole === 'guest') return 'guest';
    return 'login';
  });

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
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [adminClaimForm, setAdminClaimForm] = useState({
    fullName: 'Abdulaziz Alemu',
    email: 'abdulazizalemu0@gmail.com',
    password: '',
  });
  const [guestForm, setGuestForm] = useState({
    fullName: '',
    email: '',
    message: '',
  });

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (resetTokenFromUrl) {
      setView('reset');
      setResetConfirmForm((prev) => ({ ...prev, token: resetTokenFromUrl }));
      return;
    }
    if (initialRole === 'guest') {
      setView('guest');
      return;
    }
    setView('login');
  }, [initialRole, resetTokenFromUrl]);

  useEffect(() => {
    if (!onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    void fetch('/api/admin/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) {
          setAdminStatus(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const clearFeedback = () => {
    setFieldErrors({});
    setStatusError(null);
    setStatusSuccess(null);
  };

  const switchView = (next: FormView) => {
    setView(next);
    clearFeedback();
  };

  const handleUnifiedLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const errs = validateLoginInput(loginForm);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatusError('Please enter a valid email and password.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginForm),
      });
      const data = await res.json();
      if (data?.code === 'ADMIN_SETUP_REQUIRED') {
        setAdminClaimForm((prev) => ({
          ...prev,
          email: loginForm.email.trim().toLowerCase() || prev.email,
          password: loginForm.password,
        }));
        setView('admin-setup');
        setStatusSuccess('Complete first-time admin password setup to continue.');
        return;
      }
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

  const handleCustomerSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const errs = validateCustomerSignupInput(signupForm);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatusError('Please review the highlighted fields.');
      return;
    }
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
        setStatusError(data.message || 'Unable to create account.');
        return;
      }
      onAuthSuccess(data.user, data.token);
    } catch {
      setStatusError('Network error while creating account.');
    } finally {
      setBusy(false);
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const errs = validateMagicLinkInput({ email: magicEmail });
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: magicEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.errors) setFieldErrors(data.errors);
        setStatusError(data.message || 'Unable to send magic link.');
        return;
      }
      setStatusSuccess(
        data.liveMailConfigured
          ? 'One-time sign-in link sent to your inbox.'
          : 'Magic link prepared in the server outbox.'
      );
    } catch {
      setStatusError('Network error while requesting magic link.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const errs = validateMagicLinkInput({ email: resetEmail });
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail }),
      });
      const data = await res.json();
      setStatusSuccess(data.message || 'If an account matches, a reset link was dispatched.');
    } catch {
      setStatusError('Network error while requesting password reset.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const errs = validatePasswordResetConfirmInput(resetConfirmForm);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resetConfirmForm),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        setStatusError(data.message || 'Password reset link expired or invalid.');
        return;
      }
      onClearUrlTokens?.();
      onAuthSuccess(data.user, data.token);
    } catch {
      setStatusError('Network error while updating password.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const errs = validateAdminClaimInput(adminClaimForm);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatusError('Please review the highlighted fields.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(adminClaimForm),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        if (data.errors) setFieldErrors(data.errors);
        setStatusError(data.message || 'Unable to set up admin account.');
        return;
      }
      onAuthSuccess(data.user, data.token);
    } catch {
      setStatusError('Network error while setting up admin account.');
    } finally {
      setBusy(false);
    }
  };

  const handleGuestMessageStart = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const errs = validateGuestChatInput({
      fullName: guestForm.fullName,
      email: guestForm.email,
    });
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatusError('Please enter your name and a valid email address.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: guestForm.fullName,
          email: guestForm.email,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        if (data.errors) setFieldErrors(data.errors);
        setStatusError(data.message || 'Unable to open guest messaging.');
        return;
      }
      const trimmedMsg = guestForm.message.trim();
      onAuthSuccess(data.user, data.token, trimmedMsg || undefined);
    } catch {
      setStatusError('Network error while connecting to chat.');
    } finally {
      setBusy(false);
    }
  };

  const needsFirstRunClaim =
    adminStatus !== null && !adminStatus.envConfigured && !adminStatus.adminClaimed;

  const headingByView: Record<FormView, string> = {
    login: 'Get Started',
    signup: 'Create a Yara account',
    magic: 'Email sign-in link',
    reset: resetTokenFromUrl ? 'Set new password' : 'Reset password',
    guest: 'Message Yara',
    'admin-setup': 'Set up Yara admin',
  };

  const card = (
    <div
      data-testid="entry-access-modal"
      className="w-full max-w-[440px] mx-auto bg-white border border-slate-200 rounded-2xl shadow-xl p-6 sm:p-8 space-y-6"
    >
      {/* Minimal Header */}
      <div className="flex items-center justify-between gap-4">
        <img
          src="/assets/aistudio/Yara_Technologies_Logo_with_Digital_Swoosh_553a5101.png"
          alt="Yara Technologies"
          className="h-9 w-auto object-contain shrink-0"
        />
        {onClose && (
          <button
            type="button"
            data-testid="entry-gate-close"
            onClick={onClose}
            aria-label="Close login form"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="space-y-1">
        {view !== 'login' && (
          <button
            type="button"
            data-testid="customer-login-tab"
            onClick={() => switchView('login')}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#003B8E] mb-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to log in</span>
          </button>
        )}
        <h2
          id="entry-gate-title"
          className={
            view === 'login'
              ? 'inline-block px-4 py-2 rounded-lg bg-[#003B8E] text-white text-xl font-bold tracking-tight'
              : 'text-2xl font-bold text-[#002B6B] tracking-tight'
          }
        >
          {headingByView[view]}
        </h2>
      </div>

      {statusError && (
        <div
          role="alert"
          className="text-xs sm:text-sm font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
        >
          {statusError}
        </div>
      )}

      {statusSuccess && (
        <div
          role="status"
          className="text-xs sm:text-sm font-medium text-[#002B6B] bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5"
        >
          {statusSuccess}
        </div>
      )}

      {/* Unified Single Login Form (Customer & Admin) */}
      {view === 'login' && (
        <form onSubmit={handleUnifiedLogin} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="block text-xs font-medium text-slate-700">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={loginForm.email}
              onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
              placeholder="you@example.com"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.email && <p className="text-xs text-red-700">{fieldErrors.email}</p>}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                Password
              </label>
              <button
                type="button"
                data-testid="auth-tab-reset"
                onClick={() => switchView('reset')}
                className="text-xs font-medium text-[#003B8E] hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={loginForm.password}
              onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
              placeholder="Enter your password"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.password && <p className="text-xs text-red-700">{fieldErrors.password}</p>}
          </div>

          <button
            type="submit"
            disabled={busy}
            data-testid="unified-login-submit"
            className="w-full min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Logging in...' : 'Log in'}
          </button>

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-slate-600">
            <button
              type="button"
              data-testid="customer-signup-tab"
              onClick={() => switchView('signup')}
              className="font-semibold text-[#003B8E] hover:underline cursor-pointer"
            >
              Create account
            </button>
            <div className="flex items-center gap-3">
              <button
                type="button"
                data-testid="auth-tab-magic"
                onClick={() => switchView('magic')}
                className="hover:text-[#003B8E] hover:underline cursor-pointer"
              >
                Magic link
              </button>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <button
                type="button"
                data-testid="gate-role-guest"
                onClick={() => switchView('guest')}
                className="hover:text-[#003B8E] hover:underline cursor-pointer"
              >
                Guest message
              </button>
            </div>
          </div>

          {needsFirstRunClaim && (
            <div className="text-center">
              <button
                type="button"
                data-testid="gate-role-admin"
                onClick={() => switchView('admin-setup')}
                className="text-xs text-slate-500 hover:text-[#003B8E] hover:underline cursor-pointer"
              >
                First-time admin setup
              </button>
            </div>
          )}
        </form>
      )}

      {/* Customer Sign Up */}
      {view === 'signup' && (
        <form onSubmit={handleCustomerSignup} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="signup-fullName" className="block text-xs font-medium text-slate-700">
              Full name
            </label>
            <input
              id="signup-fullName"
              type="text"
              autoComplete="name"
              required
              value={signupForm.fullName}
              onChange={(e) => setSignupForm({ ...signupForm, fullName: e.target.value })}
              placeholder="Hanna Girma"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.fullName && <p className="text-xs text-red-700">{fieldErrors.fullName}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-email" className="block text-xs font-medium text-slate-700">
              Email address
            </label>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              required
              value={signupForm.email}
              onChange={(e) => setSignupForm({ ...signupForm, email: e.target.value })}
              placeholder="hanna@company.et"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.email && <p className="text-xs text-red-700">{fieldErrors.email}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-password" className="block text-xs font-medium text-slate-700">
              Password (minimum 8 characters)
            </label>
            <input
              id="signup-password"
              type="password"
              autoComplete="new-password"
              required
              value={signupForm.password}
              onChange={(e) => setSignupForm({ ...signupForm, password: e.target.value })}
              placeholder="Create a password"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.password && <p className="text-xs text-red-700">{fieldErrors.password}</p>}
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Creating account...' : 'Create account'}
          </button>
        </form>
      )}

      {/* Email Magic Link */}
      {view === 'magic' && (
        <form onSubmit={handleMagicLink} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="magic-email" className="block text-xs font-medium text-slate-700">
              Email address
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
            {fieldErrors.email && <p className="text-xs text-red-700">{fieldErrors.email}</p>}
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Sending link...' : 'Send sign-in link'}
          </button>
        </form>
      )}

      {/* Password Reset */}
      {view === 'reset' && (
        resetTokenFromUrl ? (
          <form onSubmit={handleConfirmReset} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="reset-password" className="block text-xs font-medium text-slate-700">
                New password (minimum 8 characters)
              </label>
              <input
                id="reset-password"
                type="password"
                value={resetConfirmForm.newPassword}
                onChange={(e) =>
                  setResetConfirmForm({ ...resetConfirmForm, newPassword: e.target.value })
                }
                placeholder="Enter new password"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
              />
              {fieldErrors.newPassword && (
                <p className="text-xs text-red-700">{fieldErrors.newPassword}</p>
              )}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Updating password...' : 'Save password & log in'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRequestReset} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="forgot-email" className="block text-xs font-medium text-slate-700">
                Email address
              </label>
              <input
                id="forgot-email"
                type="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
              />
              {fieldErrors.email && <p className="text-xs text-red-700">{fieldErrors.email}</p>}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Sending link...' : 'Send reset link'}
            </button>
          </form>
        )
      )}

      {/* First-Run Admin Setup */}
      {view === 'admin-setup' && (
        <form onSubmit={handleAdminClaim} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="admin-claim-name" className="block text-xs font-medium text-slate-700">
              Admin name
            </label>
            <input
              id="admin-claim-name"
              type="text"
              required
              value={adminClaimForm.fullName}
              onChange={(e) => setAdminClaimForm({ ...adminClaimForm, fullName: e.target.value })}
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.fullName && <p className="text-xs text-red-700">{fieldErrors.fullName}</p>}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="admin-claim-email" className="block text-xs font-medium text-slate-700">
              Admin email
            </label>
            <input
              id="admin-claim-email"
              type="email"
              required
              value={adminClaimForm.email}
              onChange={(e) => setAdminClaimForm({ ...adminClaimForm, email: e.target.value })}
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.email && <p className="text-xs text-red-700">{fieldErrors.email}</p>}
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="admin-claim-password"
              className="block text-xs font-medium text-slate-700"
            >
              Password (minimum 8 characters)
            </label>
            <input
              id="admin-claim-password"
              type="password"
              required
              value={adminClaimForm.password}
              onChange={(e) => setAdminClaimForm({ ...adminClaimForm, password: e.target.value })}
              placeholder="Choose a strong password"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.password && <p className="text-xs text-red-700">{fieldErrors.password}</p>}
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Setting up...' : 'Save & log in as admin'}
          </button>
        </form>
      )}

      {/* Guest Direct Messaging */}
      {view === 'guest' && (
        <form onSubmit={handleGuestMessageStart} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="guest-name" className="block text-xs font-medium text-slate-700">
              Your name
            </label>
            <input
              id="guest-name"
              type="text"
              required
              value={guestForm.fullName}
              onChange={(e) => setGuestForm({ ...guestForm, fullName: e.target.value })}
              placeholder="Dawit Bekele"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.fullName && <p className="text-xs text-red-700">{fieldErrors.fullName}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="guest-email" className="block text-xs font-medium text-slate-700">
              Email address
            </label>
            <input
              id="guest-email"
              type="email"
              required
              value={guestForm.email}
              onChange={(e) => setGuestForm({ ...guestForm, email: e.target.value })}
              placeholder="dawit@company.et"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.email && <p className="text-xs text-red-700">{fieldErrors.email}</p>}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="guest-initial-message"
              className="block text-xs font-medium text-slate-700"
            >
              Message (optional)
            </label>
            <textarea
              id="guest-initial-message"
              rows={3}
              value={guestForm.message}
              onChange={(e) => setGuestForm({ ...guestForm, message: e.target.value })}
              placeholder="How can we help?"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Opening chat...' : 'Start message'}
          </button>
        </form>
      )}
    </div>
  );

  if (inline) {
    return (
      <div data-testid="entry-access-gate" className="py-6">
        {card}
      </div>
    );
  }

  return (
    <div
      data-testid="entry-access-gate"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-gate-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/50 backdrop-blur-[2px] overflow-y-auto"
    >
      {card}
    </div>
  );
}

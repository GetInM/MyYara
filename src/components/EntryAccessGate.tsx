import { useEffect, useState } from 'react';
import {
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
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
type CustomerSubMode = 'login' | 'signup' | 'magic' | 'reset';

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
}

export function EntryAccessGate({
  initialRole = 'customer',
  resetTokenFromUrl,
  onAuthSuccess,
  onClearUrlTokens,
  onClose,
}: EntryAccessGateProps) {
  const [role, setRole] = useState<EntryRole>(() =>
    resetTokenFromUrl ? 'customer' : initialRole
  );
  const [customerMode, setCustomerMode] = useState<CustomerSubMode>(() =>
    resetTokenFromUrl ? 'reset' : 'login'
  );

  // Customer forms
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

  // Admin status & forms
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [adminClaimForm, setAdminClaimForm] = useState({
    fullName: 'Abdulaziz Alemu',
    email: 'abdulazizalemu0@gmail.com',
    password: '',
  });
  const [adminLoginForm, setAdminLoginForm] = useState({
    email: 'abdulazizalemu0@gmail.com',
    password: '',
  });

  // Guest messaging form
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
    setRole(resetTokenFromUrl ? 'customer' : initialRole);
  }, [initialRole, resetTokenFromUrl]);

  useEffect(() => {
    if (resetTokenFromUrl) {
      setCustomerMode('reset');
      setResetConfirmForm((prev) => ({ ...prev, token: resetTokenFromUrl }));
    }
  }, [resetTokenFromUrl]);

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

  const switchRole = (next: EntryRole) => {
    setRole(next);
    clearFeedback();
  };

  const switchCustomerMode = (next: CustomerSubMode) => {
    setCustomerMode(next);
    clearFeedback();
  };

  const handleCustomerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const errs = validateLoginInput(loginForm);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatusError('Enter your registered email and password.');
      return;
    }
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

  const handleCustomerSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const errs = validateCustomerSignupInput(signupForm);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatusError('Please review the highlighted signup fields.');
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
        setStatusError(data.message || 'Unable to create customer account.');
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
          : 'Magic link prepared in the server outbox (no live email server configured in preview).'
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
        setStatusError(data.message || 'Invalid or expired reset token.');
        return;
      }
      onClearUrlTokens?.();
      onAuthSuccess(data.user, data.token);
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
      setStatusError('Review the admin setup fields.');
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
      setStatusError('Network error while setting up admin credentials.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!adminLoginForm.password.trim()) {
      setFieldErrors({ password: 'Enter the admin passcode.' });
      setStatusError('Enter the admin password or passcode.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(adminLoginForm),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        setStatusError(data.message || 'Invalid admin credentials.');
        return;
      }
      setAdminLoginForm((prev) => ({ ...prev, password: '' }));
      onAuthSuccess(data.user, data.token);
    } catch {
      setStatusError('Network error while verifying admin credentials.');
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
      setStatusError('Enter your name and email to message admin as a guest.');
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
      setStatusError('Network error while connecting to admin chat.');
    } finally {
      setBusy(false);
    }
  };

  const needsFirstRunClaim =
    adminStatus !== null && !adminStatus.envConfigured && !adminStatus.adminClaimed;

  return (
    <div
      data-testid="entry-access-gate"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-gate-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/55 backdrop-blur-[3px] overflow-y-auto"
    >
      <div
        data-testid="entry-access-modal"
        className="w-full max-w-[780px] my-auto bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden max-h-[calc(100vh-2rem)] flex flex-col"
      >
        {/* Modal Header: WooCommerce-style Get Started Onboarding */}
        <div className="px-6 py-5 sm:px-8 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#C2410C]">
              Yara Technologies · Get Started
            </p>
            <h2
              id="entry-gate-title"
              className="text-xl sm:text-2xl font-bold text-[#002B6B] tracking-tight"
            >
              Welcome to Yara Storefront — choose how to get started
            </h2>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <img
              src="/assets/aistudio/Yara_Technologies_Logo_with_Digital_Swoosh_553a5101.png"
              alt="Yara Technologies"
              className="h-10 w-auto object-contain hidden sm:block shrink-0"
            />
            {onClose && (
              <button
                type="button"
                data-testid="entry-gate-close"
                onClick={onClose}
                aria-label="Back to landing view"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Modal Body */}
        <div className="p-6 sm:p-8 space-y-5 overflow-y-auto">
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Pick your starting path: <strong>01. Customer Account</strong> unlocks our Shop Catalog, Sprint Bookings, Subscriptions, Extensions, and Checkout in ETB. <strong>02. Store Admin</strong> opens your WooCommerce Home Setup, Orders, Analytics, Extensions &amp; Live Inbox. Only <strong>03. Guest Support</strong> chats directly without signing in.
          </p>

          {/* Primary Onboarding Step Switcher */}
          <div
            role="tablist"
            aria-label="Choose access role"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-1.5 bg-slate-100 rounded-xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={role === 'customer'}
              data-testid="gate-role-customer"
              onClick={() => switchRole('customer')}
              className={`flex flex-col items-start gap-0.5 px-3.5 py-2.5 text-left rounded-lg transition-colors cursor-pointer ${
                role === 'customer'
                  ? 'bg-[#003B8E] text-white shadow-sm'
                  : 'text-slate-700 hover:text-[#003B8E]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap">
                <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>01. Customer</span>
              </span>
              <span
                className={`text-[11px] ${
                  role === 'customer' ? 'text-blue-100' : 'text-slate-500'
                }`}
              >
                Shop catalog &amp; checkout
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={role === 'admin'}
              data-testid="gate-role-admin"
              onClick={() => switchRole('admin')}
              className={`flex flex-col items-start gap-0.5 px-3.5 py-2.5 text-left rounded-lg transition-colors cursor-pointer ${
                role === 'admin'
                  ? 'bg-[#003B8E] text-white shadow-sm'
                  : 'text-slate-700 hover:text-[#003B8E]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>02. Store Admin</span>
              </span>
              <span
                className={`text-[11px] ${
                  role === 'admin' ? 'text-blue-100' : 'text-slate-500'
                }`}
              >
                WooCommerce console &amp; inbox
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={role === 'guest'}
              data-testid="gate-role-guest"
              onClick={() => switchRole('guest')}
              className={`flex flex-col items-start gap-0.5 px-3.5 py-2.5 text-left rounded-lg transition-colors cursor-pointer ${
                role === 'guest'
                  ? 'bg-[#C2410C] text-white shadow-sm'
                  : 'text-slate-700 hover:text-[#C2410C]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap">
                <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>03. Guest Chat</span>
              </span>
              <span
                className={`text-[11px] ${
                  role === 'guest' ? 'text-orange-100' : 'text-slate-500'
                }`}
              >
                Message admin directly
              </span>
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

          {/* Customer Credentials (Sign In / Sign Up / Magic / Reset) */}
          {role === 'customer' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  data-testid="customer-login-tab"
                  onClick={() => switchCustomerMode('login')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    customerMode === 'login'
                      ? 'bg-white text-[#002B6B] shadow-sm'
                      : 'text-slate-600 hover:text-[#003B8E]'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  data-testid="customer-signup-tab"
                  onClick={() => switchCustomerMode('signup')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    customerMode === 'signup'
                      ? 'bg-white text-[#002B6B] shadow-sm'
                      : 'text-slate-600 hover:text-[#003B8E]'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Up</span>
                </button>
                <button
                  type="button"
                  data-testid="auth-tab-magic"
                  onClick={() => switchCustomerMode('magic')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    customerMode === 'magic'
                      ? 'bg-white text-[#002B6B] shadow-sm'
                      : 'text-slate-600 hover:text-[#003B8E]'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Magic Link</span>
                </button>
                <button
                  type="button"
                  data-testid="auth-tab-reset"
                  onClick={() => switchCustomerMode('reset')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    customerMode === 'reset'
                      ? 'bg-white text-[#002B6B] shadow-sm'
                      : 'text-slate-600 hover:text-[#003B8E]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Password</span>
                </button>
              </div>

              {customerMode === 'login' && (
                <form onSubmit={handleCustomerLogin} noValidate className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="login-email" className="block text-xs font-medium text-slate-700">
                      Customer Email
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      required
                      value={loginForm.email}
                      onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                      placeholder="you@company.et"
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
                    {busy ? 'Signing In...' : 'Sign In as Customer'}
                  </button>
                </form>
              )}

              {customerMode === 'signup' && (
                <form onSubmit={handleCustomerSignup} noValidate className="space-y-4">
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
                    {busy ? 'Creating Customer Account...' : 'Create Customer Account'}
                  </button>
                </form>
              )}

              {customerMode === 'magic' && (
                <form onSubmit={handleMagicLink} noValidate className="space-y-4">
                  <p className="text-xs text-slate-600">
                    Receive a one-time 15-minute customer sign-in link via email.
                  </p>
                  <div className="space-y-1.5">
                    <label htmlFor="magic-email" className="block text-xs font-medium text-slate-700">
                      Customer Email Address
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

              {customerMode === 'reset' && (
                <div className="space-y-5">
                  {resetTokenFromUrl ? (
                    <form onSubmit={handleConfirmReset} noValidate className="space-y-4">
                      <p className="text-xs text-slate-600">
                        Choose a new password for your customer account.
                      </p>
                      <div className="space-y-1.5">
                        <label htmlFor="reset-password" className="block text-xs font-medium text-slate-700">
                          New Password (minimum 8 characters)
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
                        className="w-full min-h-[44px] px-6 py-2.5 text-sm font-medium text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {busy ? 'Updating Password...' : 'Save New Password & Sign In'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleRequestReset} noValidate className="space-y-4">
                      <p className="text-xs text-slate-600">
                        Enter your customer email to receive a password reset link.
                      </p>
                      <div className="space-y-1.5">
                        <label htmlFor="forgot-email" className="block text-xs font-medium text-slate-700">
                          Customer Email
                        </label>
                        <input
                          id="forgot-email"
                          type="email"
                          value={resetEmail}
                          onChange={(e) => setResetEmail(e.target.value)}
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
                        {busy ? 'Sending Reset Link...' : 'Request Password Reset'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Admin Credentials (Claim Setup or Sign In) */}
          {role === 'admin' && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
                <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-[#003B8E] shrink-0">
                  {needsFirstRunClaim ? (
                    <KeyRound className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  )}
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-[#002B6B]">
                    {needsFirstRunClaim ? 'Admin Account Sign Up (First-Run Setup)' : 'Admin Sign In'}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {needsFirstRunClaim
                      ? 'Set up your owner administrator email and password to manage the inbox, pricing, and bookings.'
                      : adminStatus?.envConfigured
                      ? 'Enter the server-configured admin passcode to sign in to the Yara Admin Console.'
                      : 'Sign in with your administrator email and password.'}
                  </p>
                </div>
              </div>

              {needsFirstRunClaim ? (
                <form onSubmit={handleAdminClaim} noValidate className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="admin-claim-name" className="block text-xs font-medium text-slate-700">
                      Admin Name
                    </label>
                    <input
                      id="admin-claim-name"
                      type="text"
                      required
                      value={adminClaimForm.fullName}
                      onChange={(e) => setAdminClaimForm({ ...adminClaimForm, fullName: e.target.value })}
                      className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                    />
                    {fieldErrors.fullName && (
                      <p className="text-xs text-red-700">{fieldErrors.fullName}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="admin-claim-email" className="block text-xs font-medium text-slate-700">
                      Admin Email
                    </label>
                    <input
                      id="admin-claim-email"
                      type="email"
                      required
                      value={adminClaimForm.email}
                      onChange={(e) => setAdminClaimForm({ ...adminClaimForm, email: e.target.value })}
                      className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                    />
                    {fieldErrors.email && (
                      <p className="text-xs text-red-700">{fieldErrors.email}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="admin-claim-password" className="block text-xs font-medium text-slate-700">
                      Set Admin Password (minimum 8 characters)
                    </label>
                    <input
                      id="admin-claim-password"
                      type="password"
                      required
                      value={adminClaimForm.password}
                      onChange={(e) => setAdminClaimForm({ ...adminClaimForm, password: e.target.value })}
                      placeholder="Choose a strong admin password"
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
                    {busy ? 'Setting Up Admin...' : 'Claim Admin Access'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleAdminLogin} noValidate className="space-y-4">
                  {!adminStatus?.envConfigured && (
                    <div className="space-y-1.5">
                      <label htmlFor="admin-login-email" className="block text-xs font-medium text-slate-700">
                        Admin Email
                      </label>
                      <input
                        id="admin-login-email"
                        type="email"
                        value={adminLoginForm.email}
                        onChange={(e) => setAdminLoginForm({ ...adminLoginForm, email: e.target.value })}
                        className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                      />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <label htmlFor="admin-login-password" className="block text-xs font-medium text-slate-700">
                      {adminStatus?.envConfigured ? 'Admin Passcode' : 'Admin Password'}
                    </label>
                    <input
                      id="admin-login-password"
                      type="password"
                      required
                      value={adminLoginForm.password}
                      onChange={(e) => setAdminLoginForm({ ...adminLoginForm, password: e.target.value })}
                      placeholder="Enter admin password"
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
                    {busy ? 'Signing In...' : 'Sign In as Admin'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Guest Direct Messaging (No Login Required) */}
          {role === 'guest' && (
            <form onSubmit={handleGuestMessageStart} noValidate className="space-y-4">
              <div className="pb-3 border-b border-slate-100 space-y-1">
                <h3 className="text-base font-bold text-[#002B6B]">
                  Message Admin Without Login
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Guests can chat directly with Abdulaziz Alemu using a temporary session. Other platform pages (catalog packages, checkout, and admin tools) remain locked until you sign in or sign up.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="guest-name" className="block text-xs font-medium text-slate-700">
                    Your Name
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
                    required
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

              <div className="space-y-1.5">
                <label htmlFor="guest-initial-message" className="block text-xs font-medium text-slate-700">
                  Initial Message (optional)
                </label>
                <textarea
                  id="guest-initial-message"
                  rows={3}
                  value={guestForm.message}
                  onChange={(e) => setGuestForm({ ...guestForm, message: e.target.value })}
                  placeholder="Describe the software, browser extension, or question you'd like to discuss with Admin..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] px-6 py-2.5 text-sm font-medium text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Opening Guest Chat...' : 'Message Admin as Guest'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

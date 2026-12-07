import { useEffect, useState } from 'react';
import { ArrowLeft, Mail, MessageCircle, Smartphone, X } from 'lucide-react';
import {
  isValidPhoneFormat,
  validateAdminClaimInput,
  validateCustomerSignupInput,
  validateGuestChatInput,
  validateLoginInput,
  validateMagicLinkInput,
  validatePasswordResetConfirmInput,
  type PublicUser,
  type VerificationMethod,
} from '../lib/auth';

type EntryRole = 'customer' | 'admin' | 'guest';
type FormView =
  | 'login'
  | 'signup'
  | 'verify-email'
  | 'magic'
  | 'reset'
  | 'guest'
  | 'admin-setup';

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
    confirmPassword: '',
    verificationMethod: 'email' as VerificationMethod,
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

  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('');
  const [pendingVerifyMethod, setPendingVerifyMethod] = useState<VerificationMethod>('email');
  const [pendingVerifyPhone, setPendingVerifyPhone] = useState('');
  const [verifyTokenInput, setVerifyTokenInput] = useState('');
  const [verifyOtpInput, setVerifyOtpInput] = useState('');
  const [verifyChannelConfigured, setVerifyChannelConfigured] = useState<boolean | null>(null);
  const [verifyLiveMail, setVerifyLiveMail] = useState<boolean | null>(null);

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
      if (data?.code === 'EMAIL_NOT_VERIFIED') {
        const method: VerificationMethod =
          data.verificationMethod === 'sms' || data.verificationMethod === 'whatsapp'
            ? data.verificationMethod
            : 'email';
        setPendingVerifyEmail(loginForm.email.trim().toLowerCase());
        setPendingVerifyMethod(method);
        setPendingVerifyPhone(typeof data.phone === 'string' ? data.phone : '');
        setVerifyTokenInput('');
        setVerifyOtpInput('');
        setVerifyChannelConfigured(
          typeof data.channelConfigured === 'boolean' ? data.channelConfigured : null
        );
        setVerifyLiveMail(
          typeof data.liveMailConfigured === 'boolean' ? data.liveMailConfigured : null
        );
        setView('verify-email');
        setStatusError(
          data.message ||
            'Please verify your account before signing in.'
        );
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
      if (!res.ok || !data.user) {
        if (data.errors) setFieldErrors(data.errors);
        setStatusError(data.message || 'Unable to create account.');
        return;
      }
      if (data.verificationRequired || !data.token) {
        const method: VerificationMethod =
          data.verificationMethod === 'sms' || data.verificationMethod === 'whatsapp'
            ? data.verificationMethod
            : signupForm.verificationMethod;
        const phoneVal = data.user.phone || signupForm.phone.trim();
        const channelLive =
          typeof data.channelConfigured === 'boolean'
            ? data.channelConfigured
            : method === 'email' && typeof data.liveMailConfigured === 'boolean'
              ? data.liveMailConfigured
              : null;
        setPendingVerifyEmail(data.user.email || signupForm.email.trim().toLowerCase());
        setPendingVerifyMethod(method);
        setPendingVerifyPhone(phoneVal);
        setVerifyChannelConfigured(channelLive);
        setVerifyLiveMail(
          typeof data.liveMailConfigured === 'boolean' ? data.liveMailConfigured : null
        );
        setVerifyTokenInput('');
        setVerifyOtpInput('');
        setView('verify-email');
        if (method === 'whatsapp') {
          setStatusSuccess(
            channelLive
              ? `Account created! We sent a 6-digit WhatsApp code to ${phoneVal}.`
              : `Account created! Enter the 6-digit WhatsApp verification code for ${phoneVal} to continue.`
          );
        } else if (method === 'sms') {
          setStatusSuccess(
            channelLive
              ? `Account created! We sent a 6-digit SMS code to ${phoneVal}.`
              : `Account created! Enter the 6-digit SMS verification code for ${phoneVal} to continue.`
          );
        } else {
          setStatusSuccess(
            data.liveMailConfigured
              ? `Account created! We sent a verification link to ${data.user.email}.`
              : `Account created! Verify ${data.user.email} using the verification link before signing in.`
          );
        }
        return;
      }
      onAuthSuccess(data.user, data.token);
    } catch {
      setStatusError('Network error while creating account.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async (overrideMethod?: VerificationMethod) => {
    clearFeedback();
    const method = overrideMethod ?? pendingVerifyMethod;
    const targetEmail = pendingVerifyEmail.trim().toLowerCase();
    if (!targetEmail) {
      setStatusError('Please enter your email address.');
      return;
    }
    const trimmedPhone = pendingVerifyPhone.trim();
    if (method !== 'email') {
      if (!trimmedPhone) {
        setFieldErrors({ phone: 'Enter your phone number with country code to receive a code.' });
        setStatusError('Please enter your phone number with country code (e.g. +251902452700).');
        return;
      }
      if (!isValidPhoneFormat(trimmedPhone)) {
        setFieldErrors({ phone: 'Enter a valid phone number with country code (e.g. +251902452700).' });
        setStatusError('Enter a valid phone number with country code.');
        return;
      }
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/verify-email/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          method,
          ...(method !== 'email' ? { phone: trimmedPhone } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.errors) setFieldErrors(data.errors);
        setStatusError(data.message || 'Unable to send verification code.');
        return;
      }
      if (typeof data.channelConfigured === 'boolean') {
        setVerifyChannelConfigured(data.channelConfigured);
      }
      if (typeof data.liveMailConfigured === 'boolean') {
        setVerifyLiveMail(data.liveMailConfigured);
      }
      setStatusSuccess(
        data.message || 'If an unverified account matches that email, a new verification message has been sent.'
      );
    } catch {
      setStatusError('Network error while sending verification.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const cleanCode = verifyOtpInput.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setStatusError('Enter the 6-digit verification code.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: pendingVerifyEmail.trim().toLowerCase(),
          code: cleanCode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        setStatusError(data.message || 'Verification code is invalid or expired.');
        return;
      }
      onAuthSuccess(data.user, data.token);
    } catch {
      setStatusError('Network error while verifying code.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    let raw = verifyTokenInput.trim();
    if (!raw) {
      setStatusError('Paste the verification link or code from your email.');
      return;
    }
    // Extract ?verify= token if user pasted the full verification URL
    try {
      if (raw.includes('verify=')) {
        const parsed = new URL(raw.startsWith('http') ? raw : `http://localhost${raw.startsWith('/') ? '' : '/'}${raw}`);
        const extracted = parsed.searchParams.get('verify');
        if (extracted) raw = extracted.trim();
      }
    } catch {
      // Fall back to raw token string
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: raw }),
      });
      const data = await res.json();
      if (!res.ok || !data.user || !data.token) {
        setStatusError(data.message || 'Verification link or token is invalid or expired.');
        return;
      }
      onAuthSuccess(data.user, data.token);
    } catch {
      setStatusError('Network error while verifying email.');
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
    'verify-email': 'Verify your account',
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.email && <p className="text-xs text-red-700">{fieldErrors.email}</p>}
          </div>

          <fieldset className="space-y-1.5">
            <legend className="block text-xs font-medium text-slate-700">
              Verification method
            </legend>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Verification method">
              {(
                [
                  { id: 'email', label: 'Email', Icon: Mail },
                  { id: 'sms', label: 'SMS', Icon: Smartphone },
                  { id: 'whatsapp', label: 'WhatsApp', Icon: MessageCircle },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = signupForm.verificationMethod === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`signup-method-${id}`}
                    onClick={() => {
                      setSignupForm({ ...signupForm, verificationMethod: id });
                      if (fieldErrors.phone && id === 'email') {
                        const nextErrors = { ...fieldErrors };
                        delete nextErrors.phone;
                        setFieldErrors(nextErrors);
                      }
                    }}
                    className={`min-h-[42px] px-2.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#003B8E] text-white border-[#003B8E]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <label htmlFor="signup-phone" className="block text-xs font-medium text-slate-700">
              Phone number{' '}
              {signupForm.verificationMethod === 'email' ? (
                <span className="text-slate-500 font-normal">(optional)</span>
              ) : (
                <span className="text-red-700 font-semibold">*</span>
              )}
            </label>
            <input
              id="signup-phone"
              data-testid="signup-phone"
              type="tel"
              autoComplete="tel"
              required={signupForm.verificationMethod !== 'email'}
              value={signupForm.phone}
              onChange={(e) => setSignupForm({ ...signupForm, phone: e.target.value })}
              placeholder="+251902452700"
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.phone && <p className="text-xs text-red-700">{fieldErrors.phone}</p>}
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.password && <p className="text-xs text-red-700">{fieldErrors.password}</p>}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="signup-confirmPassword"
              className="block text-xs font-medium text-slate-700"
            >
              Confirm password
            </label>
            <input
              id="signup-confirmPassword"
              data-testid="signup-confirm-password"
              type="password"
              autoComplete="new-password"
              required
              value={signupForm.confirmPassword}
              onChange={(e) => setSignupForm({ ...signupForm, confirmPassword: e.target.value })}
              placeholder="Re-enter your password"
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
            />
            {fieldErrors.confirmPassword && (
              <p className="text-xs text-red-700">{fieldErrors.confirmPassword}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={busy}
            data-testid="signup-submit"
            className="w-full min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Creating account...' : 'Create account'}
          </button>
        </form>
      )}

      {/* Account Verification Required (Email, SMS, or WhatsApp) */}
      {view === 'verify-email' && (
        <div data-testid="verify-email-gate" className="space-y-4">
          <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Choose verification channel">
            {(
              [
                { id: 'email', label: 'Email', Icon: Mail },
                { id: 'sms', label: 'SMS', Icon: Smartphone },
                { id: 'whatsapp', label: 'WhatsApp', Icon: MessageCircle },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = pendingVerifyMethod === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`verify-channel-${id}`}
                  onClick={() => {
                    setPendingVerifyMethod(id);
                    clearFeedback();
                  }}
                  className={`min-h-[40px] px-2.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#003B8E] text-white border-[#003B8E]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs sm:text-sm text-slate-800 space-y-1.5 leading-relaxed">
            {pendingVerifyMethod === 'email' ? (
              <>
                <p>
                  Verify your account{' '}
                  {pendingVerifyEmail && (
                    <strong className="font-mono text-[#002B6B] break-all">
                      {pendingVerifyEmail}
                    </strong>
                  )}{' '}
                  before accessing Yara.
                </p>
                <p className="text-xs text-slate-600">
                  {verifyLiveMail === false
                    ? 'Open the verification link from the server outbox (or ask a store admin) — or paste the link/token below.'
                    : 'Click the verification link sent to your inbox, or paste the link/token below.'}
                </p>
              </>
            ) : (
              <>
                <p>
                  Enter the 6-digit{' '}
                  <strong>{pendingVerifyMethod === 'whatsapp' ? 'WhatsApp' : 'SMS'}</strong> code
                  for{' '}
                  <strong
                    className={`font-mono text-[#002B6B] ${pendingVerifyPhone ? 'whitespace-nowrap' : 'break-all'}`}
                  >
                    {pendingVerifyPhone || pendingVerifyEmail}
                  </strong>{' '}
                  to activate your account.
                </p>
                <p className="text-xs text-slate-600">
                  {verifyChannelConfigured === false
                    ? `Live ${pendingVerifyMethod === 'whatsapp' ? 'WhatsApp' : 'SMS'} delivery is not configured yet — retrieve the 6-digit code from the admin outbox. Codes expire in 10 minutes.`
                    : `Codes expire in 10 minutes. Switch channels anytime above.`}
                </p>
              </>
            )}
          </div>

          {pendingVerifyMethod === 'email' ? (
            <form onSubmit={handleVerifyTokenSubmit} noValidate className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="verify-token-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Verification link or token
                </label>
                <input
                  id="verify-token-input"
                  data-testid="verify-token-input"
                  type="text"
                  value={verifyTokenInput}
                  onChange={(e) => setVerifyTokenInput(e.target.value)}
                  placeholder="Paste verification link or token"
                  className="w-full min-h-[42px] px-3.5 py-2 text-base font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
              </div>

              <button
                type="submit"
                data-testid="verify-token-submit"
                disabled={busy}
                className="w-full min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Verifying...' : 'Verify email & continue'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtpSubmit} noValidate className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="verify-phone-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Phone number (with country code)
                </label>
                <input
                  id="verify-phone-input"
                  data-testid="verify-phone-input"
                  type="tel"
                  value={pendingVerifyPhone}
                  onChange={(e) => setPendingVerifyPhone(e.target.value)}
                  placeholder="+251902452700"
                  className="w-full min-h-[42px] px-3.5 py-2 text-base font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
                {fieldErrors.phone && <p className="text-xs text-red-700">{fieldErrors.phone}</p>}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="verify-otp-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  6-digit verification code
                </label>
                <input
                  id="verify-otp-input"
                  data-testid="verify-otp-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={verifyOtpInput}
                  onChange={(e) => setVerifyOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full min-h-[44px] px-3.5 py-2 text-base font-mono tracking-[0.35em] text-center bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                />
              </div>

              <button
                type="submit"
                data-testid="verify-otp-submit"
                disabled={busy}
                className="w-full min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Verifying...' : 'Verify code & continue'}
              </button>
            </form>
          )}

          <button
            type="button"
            data-testid="resend-verification-btn"
            disabled={busy}
            onClick={() => void handleResendVerification()}
            className="w-full min-h-[42px] px-4 py-2 text-xs sm:text-sm font-medium text-[#003B8E] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {pendingVerifyMethod === 'whatsapp'
              ? 'Send / resend WhatsApp code'
              : pendingVerifyMethod === 'sms'
                ? 'Send / resend SMS code'
                : 'Resend verification email'}
          </button>
        </div>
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
                className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
                className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
              className="w-full min-h-[42px] px-3.5 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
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
              className="w-full px-3.5 py-2.5 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0066CC] resize-none"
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

import React, { useEffect, useState } from 'react';
import { ByHVT } from '../components/ByHVT';
import {
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Mail,
  Send,
  X,
  Info,
  Lock,
  User,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { isSupabaseConfigured, isLocalMock } from '../lib/supabase';
import { AtlasLogo } from '../components/AtlasLogo';

interface AuthScreensProps {
  screenType: 'login' | 'forgot' | 'reset' | 'setup' | 'invite';
  initialMode?: 'login' | 'signup';
  navigate: (path: string) => void;
  notice?: string | null;
}

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message: string;
}

export const AuthScreens: React.FC<AuthScreensProps> = ({ screenType, initialMode = 'login', navigate, notice }) => {
  const { signIn, signUp } = useAuth();

  const [mode, setMode] = useState<'login' | 'signup'>(screenType === 'login' ? initialMode : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [resending, setResending] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [demoLoading, setDemoLoading] = useState<string | null>(null);

  const addToast = (type: 'success' | 'error' | 'info', title: string, message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      removeToast(id);
    }, 6000);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const handleResendLink = async () => {
    if (!email.trim()) {
      addToast('error', 'Email Required', 'Please enter your email address to resend verification.');
      return;
    }
    setResending(true);
    const res = await authService.resendVerification(email.trim());
    setResending(false);
    if (res.error) {
      addToast('error', 'Resend Failed', res.error);
    } else {
      addToast('success', 'Email Sent', `Verification link resent to ${email.trim()}. Check your inbox & spam folder.`);
      setSuccessInfo(`Verification link resent to ${email.trim()}.`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessInfo(null);

    if (!isSupabaseConfigured) {
      const msg = 'Authentication is unavailable: this workspace is not connected to Supabase.';
      setError(msg);
      addToast('error', 'Not Configured', msg);
      return;
    }

    const cleanEmail = email.trim();
    const cleanPassword = password.trim();

    if (!cleanEmail) {
      const msg = 'Please enter your work email address.';
      setError(msg);
      addToast('error', 'Validation Error', msg);
      return;
    }
    if (!cleanPassword || cleanPassword.length < 6) {
      const msg = 'Password must be at least 6 characters.';
      setError(msg);
      addToast('error', 'Validation Error', msg);
      return;
    }

    setLoading(true);

    if (mode === 'login') {
      try {
        const result = await signIn(cleanEmail, cleanPassword);
        setLoading(false);
        if (result.error) {
          setError(result.error);
          if (result.error.toLowerCase().includes('email not confirmed')) {
            addToast('error', 'Email Not Confirmed', 'Please check your inbox to confirm your email before signing in.');
          } else {
            addToast('error', 'Sign In Failed', result.error);
          }
        } else {
          addToast('success', 'Signed In', 'Welcome back to your workspace.');
          navigate('/my-work');
        }
      } catch (err: any) {
        setLoading(false);
        const errMsg = err?.message || 'Sign in encountered an unexpected error.';
        setError(errMsg);
        addToast('error', 'Error', errMsg);
      }
    } else {
      // Sign up mode
      if (!name.trim()) {
        const msg = 'Please enter your full name.';
        setError(msg);
        addToast('error', 'Validation Error', msg);
        setLoading(false);
        return;
      }
      try {
        const result = await signUp(cleanEmail, cleanPassword, name.trim());
        setLoading(false);
        if (result.error) {
          setError(result.error);
          addToast('error', 'Sign Up Failed', result.error);
        } else if (result.needsConfirmation) {
          setConfirmationSent(true);
          addToast('info', 'Verification Required', `Confirmation email sent to ${cleanEmail}.`);
        } else {
          addToast('success', 'Account Created', 'Welcome to Atlas workspace!');
          navigate('/my-work');
        }
      } catch (err: any) {
        setLoading(false);
        const errMsg = err?.message || 'Sign up encountered an unexpected error.';
        setError(errMsg);
        addToast('error', 'Error', errMsg);
      }
    }
  };

  const isEmailNotConfirmed = error && error.toLowerCase().includes('email not confirmed');
  const isRateLimited = error && error.toLowerCase().includes('rate limit');
  const isSignupsDisabled = error && error.toLowerCase().includes('signups are disabled');

  const switchMode = (next: 'login' | 'signup') => {
    if (next === mode) return;
    setMode(next);
    setError(null);
    setSuccessInfo(null);
  };

  const quickSignIn = async (addr: string) => {
    setEmail(addr);
    setPassword(DEMO_PASSWORD);
    setError(null);
    setDemoLoading(addr);
    try {
      const result = await signIn(addr, DEMO_PASSWORD);
      if (result.error) {
        setError(result.error);
        addToast('error', 'Sign in failed', result.error);
      } else {
        navigate('/my-work');
      }
    } finally {
      setDemoLoading(null);
    }
  };

  // Dedicated recovery, setup, and invite flows (BUG-04 remediation)
  if (screenType === 'forgot') {
    const handleForgot = async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setSuccessInfo(null);
      if (!email.trim()) {
        setError('Please enter your work email address.');
        return;
      }
      setLoading(true);
      const res = await authService.sendPasswordReset(email.trim());
      setLoading(false);
      if (res.error) setError(res.error);
      else setSuccessInfo(`If an account exists for ${email.trim()}, a password reset link has been sent.`);
    };
    return (
      <div className="auth-shell">
        <ToastContainer toasts={toasts} removeToast={removeToast} />
        <LeftBrandPanel onHome={() => navigate('/')} />
        <main className="auth-form-panel">
          <div className="auth-form-wrap">
            <div className="auth-head">
              <h2 className="auth-title">Reset <span className="font-serif-accent">password</span></h2>
              <p className="auth-sub">Enter your work email and we will send a secure reset link.</p>
            </div>
            {error && <div className="auth-alert danger" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
            {successInfo && <div className="auth-alert ok" role="status"><CheckCircle2 size={16} /><span>{successInfo}</span></div>}
            <form onSubmit={handleForgot} className="auth-form" noValidate>
              <div className="auth-field">
                <label htmlFor="forgot-email">Work email</label>
                <div className="auth-input-wrap">
                  <Mail size={16} className="auth-input-icon" aria-hidden />
                  <input id="forgot-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.in" required />
                </div>
              </div>
              <button type="submit" className="auth-submit" disabled={loading || !isSupabaseConfigured}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                <span>{loading ? 'Sending…' : 'Send reset link'}</span>
              </button>
            </form>
            <button type="button" className="auth-ghost" onClick={() => navigate('/login')}>Back to sign in</button>
          </div>
        </main>
      </div>
    );
  }

  if (screenType === 'reset') {
    const handleReset = async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setSuccessInfo(null);
      setLoading(true);
      const res = await authService.updatePassword(password);
      setLoading(false);
      if (res.error) setError(res.error);
      else {
        setSuccessInfo('Password updated. You can now sign in with your new password.');
        setPassword('');
      }
    };
    return (
      <div className="auth-shell">
        <ToastContainer toasts={toasts} removeToast={removeToast} />
        <LeftBrandPanel onHome={() => navigate('/')} />
        <main className="auth-form-panel">
          <div className="auth-form-wrap">
            <div className="auth-head">
              <h2 className="auth-title">Choose a new <span className="font-serif-accent">password</span></h2>
              <p className="auth-sub">Use at least 8 characters. Open this page directly from your reset email link.</p>
            </div>
            {error && <div className="auth-alert danger" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
            {successInfo && <div className="auth-alert ok" role="status"><CheckCircle2 size={16} /><span>{successInfo}</span></div>}
            <form onSubmit={handleReset} className="auth-form" noValidate>
              <div className="auth-field">
                <label htmlFor="reset-password">New password</label>
                <div className="auth-input-wrap">
                  <Lock size={16} className="auth-input-icon" aria-hidden />
                  <input id="reset-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 8 characters" minLength={8} required />
                  <button type="button" className="auth-eye" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
              <button type="submit" className="auth-submit" disabled={loading || !isSupabaseConfigured}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                <span>{loading ? 'Updating…' : 'Update password'}</span>
              </button>
            </form>
            <button type="button" className="auth-ghost" onClick={() => navigate('/login')}>Back to sign in</button>
          </div>
        </main>
      </div>
    );
  }

  if (screenType === 'invite' || screenType === 'setup') {
    const isInvite = screenType === 'invite';
    const handleComplete = async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      if (!name.trim() || password.length < 8) {
        setError('Enter your full name and a password of at least 8 characters.');
        return;
      }
      setLoading(true);
      const res = await signUp(email.trim(), password, name.trim());
      setLoading(false);
      if (res.error) setError(res.error);
      else if (res.needsConfirmation) setConfirmationSent(true);
      else navigate('/my-work');
    };
    return (
      <div className="auth-shell">
        <ToastContainer toasts={toasts} removeToast={removeToast} />
        <LeftBrandPanel onHome={() => navigate('/')} />
        <main className="auth-form-panel">
          <div className="auth-form-wrap">
            <div className="auth-head">
              <h2 className="auth-title">{isInvite ? <>Accept <span className="font-serif-accent">invite</span></> : <>Set up <span className="font-serif-accent">account</span></>}</h2>
              <p className="auth-sub">{isInvite ? 'Complete your profile to join your organisation. Your admin approves access.' : 'Create your Atlas OS account. After verification, your admin configures organisation placement.'}</p>
            </div>
            {error && <div className="auth-alert danger" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
            <form onSubmit={handleComplete} className="auth-form" noValidate>
              <div className="auth-field">
                <label htmlFor="setup-name">Full name</label>
                <div className="auth-input-wrap"><User size={16} className="auth-input-icon" aria-hidden /><input id="setup-name" type="text" value={name} onChange={(e) => setName(e.target.value)} required /></div>
              </div>
              <div className="auth-field">
                <label htmlFor="setup-email">Work email</label>
                <div className="auth-input-wrap"><Mail size={16} className="auth-input-icon" aria-hidden /><input id="setup-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
              </div>
              <div className="auth-field">
                <label htmlFor="setup-password">Password</label>
                <div className="auth-input-wrap"><Lock size={16} className="auth-input-icon" aria-hidden /><input id="setup-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} placeholder="At least 8 characters" required /></div>
              </div>
              <button type="submit" className="auth-submit" disabled={loading || !isSupabaseConfigured}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                <span>{loading ? 'Submitting…' : isInvite ? 'Accept & continue' : 'Create account'}</span>
              </button>
            </form>
            <button type="button" className="auth-ghost" onClick={() => navigate('/login')}>Already have an account? Sign in</button>
          </div>
        </main>
      </div>
    );
  }

  // Confirmation email view
  if (confirmationSent) {
    return (
      <div className="auth-shell">
        <ToastContainer toasts={toasts} removeToast={removeToast} />
        <LeftBrandPanel onHome={() => navigate('/')} />
        <main className="auth-form-panel">
          <div className="auth-form-wrap auth-confirm">
            <span className="auth-confirm-icon"><Mail size={26} /></span>
            <h2 className="auth-title">Check your <span className="font-serif-accent">inbox</span></h2>
            <p className="auth-sub">We sent a verification link to <strong>{email}</strong>.</p>

            <ol className="auth-steps">
              <li><span>1</span>Open the email from Atlas (check spam too).</li>
              <li><span>2</span>Click <strong>Confirm your mail</strong>.</li>
              <li><span>3</span>Come back here and sign in with your password.</li>
            </ol>

            <button type="button" className="auth-submit" onClick={() => { setConfirmationSent(false); setMode('login'); }}>
              <span>Go to sign in</span>
              <ArrowRight size={16} />
            </button>
            <button type="button" className="auth-ghost" disabled={resending} onClick={handleResendLink}>
              {resending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>{resending ? 'Resending…' : 'Resend verification email'}</span>
            </button>
          </div>
        </main>
      </div>
    );
  }

  const invalid = !!error && !isEmailNotConfirmed;

  return (
    <div className="auth-shell">
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <LeftBrandPanel onHome={() => navigate('/')} />

      <main className="auth-form-panel">
        <div className="auth-form-wrap">
          <div className="auth-head">
            <h2 className="auth-title" key={mode}>
              {mode === 'login' ? (
                <>Welcome <span className="font-serif-accent">back</span></>
              ) : (
                <>Join your <span className="font-serif-accent">team</span></>
              )}
            </h2>
            <p className="auth-sub">
              {mode === 'login'
                ? 'Sign in with your work email to open your workspace.'
                : 'Create your account. Your admin approves access.'}
            </p>
          </div>

          <div className="auth-seg" role="tablist" aria-label="Sign in or create an account" data-mode={mode}>
            <span className="auth-seg-pill" aria-hidden />
            <button type="button" role="tab" aria-selected={mode === 'login'} onClick={() => switchMode('login')}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === 'signup'} onClick={() => switchMode('signup')}>Create account</button>
          </div>

          {notice && (
            <div className="auth-alert warn" role="status">
              <Info size={16} />
              <span>{notice}</span>
            </div>
          )}

          {successInfo && (
            <div className="auth-alert ok" role="status">
              <CheckCircle2 size={16} />
              <span>{successInfo}</span>
            </div>
          )}

          {error && (
            <div className="auth-alert danger" role="alert">
              <AlertCircle size={16} />
              <div className="auth-alert-body">
                <strong>
                  {isEmailNotConfirmed ? 'Email verification required' : isRateLimited ? 'Email rate limit reached' : isSignupsDisabled ? 'Email sign-ups are turned off' : error}
                </strong>
                {isSignupsDisabled && (
                  <p>
                    New sign-ups are switched off for this Supabase project. In <b>Supabase → Authentication → Providers → Email</b>, keep
                    “Enable Email provider” and “Allow new users to sign up” on, and turn “Confirm email” off.
                  </p>
                )}
                {isRateLimited && (
                  <p>
                    Supabase's shared mail server sends about 3 confirmation emails an hour. To allow instant sign-ups, turn off
                    “Confirm email” in <b>Supabase → Authentication → Providers → Email</b>.
                  </p>
                )}
                {isEmailNotConfirmed && (
                  <>
                    <p><b>{email}</b> isn't confirmed yet. Use the link we sent to your inbox.</p>
                    <button type="button" className="auth-inline-btn" onClick={handleResendLink} disabled={resending}>
                      {resending ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                      <span>Resend verification email</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form" key={mode} noValidate>
            {mode === 'signup' && (
              <div className="auth-field">
                <label htmlFor="auth-name">Full name</label>
                <div className={`auth-input-wrap${error && !name.trim() ? ' invalid' : ''}`}>
                  <User size={16} className="auth-input-icon" aria-hidden />
                  <input id="auth-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Aarav Sharma" autoComplete="name" required />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="auth-email">Work email</label>
              <div className={`auth-input-wrap${invalid ? ' invalid' : ''}`}>
                <Mail size={16} className="auth-input-icon" aria-hidden />
                <input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.in" autoComplete="email" required />
              </div>
            </div>

            <div className="auth-field">
              <div className="auth-field-row">
                <label htmlFor="auth-password">Password</label>
                {mode === 'login' && (
                  <button type="button" className="auth-link" onClick={() => navigate('/forgot')}>Forgot password?</button>
                )}
              </div>
              <div className={`auth-input-wrap${invalid ? ' invalid' : ''}`}>
                <Lock size={16} className="auth-input-icon" aria-hidden />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'login' ? 'Your password' : 'At least 6 characters'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                />
                <button
                  type="button"
                  className="auth-eye"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button type="submit" className="auth-submit" disabled={loading || !isSupabaseConfigured}>
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>{mode === 'login' ? 'Signing in…' : 'Creating account…'}</span>
                </>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Sign in' : 'Create account'}</span>
                  <ArrowRight size={16} className="auth-submit-arrow" />
                </>
              )}
            </button>
          </form>

          {isLocalMock && mode === 'login' && (
            <section className="auth-demo" aria-label="Demo workspace">
              <div className="auth-demo-head">
                <Sparkles size={14} />
                <span>Explore the demo workspace</span>
                <small>One click, no password</small>
              </div>
              <div className="auth-demo-grid">
                {DEMO_ROLES.map((r) => (
                  <button key={r.email} type="button" className="auth-demo-role" onClick={() => quickSignIn(r.email)} disabled={!!demoLoading}>
                    <span className="auth-demo-avatar" style={{ background: r.tone }}>
                      {demoLoading === r.email ? <Loader2 size={13} className="animate-spin" /> : r.initials}
                    </span>
                    <span className="auth-demo-text">
                      <b>{r.role}</b>
                      <small>{r.name}</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="auth-trust">
            <ShieldCheck size={14} />
            <span>Encrypted in transit · Role-based access for every record</span>
          </div>
        </div>
      </main>
    </div>
  );
};

/** Interactive Toast Container */
const ToastContainer: React.FC<{ toasts: ToastMessage[]; removeToast: (id: string) => void }> = ({
  toasts,
  removeToast
}) => {
  if (toasts.length === 0) return null;

  return (
    <div style={{
      position: 'fixed',
      top: 20,
      right: 20,
      zIndex: 9999,
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
      maxWidth: 380,
      width: '100%',
      pointerEvents: 'none'
    }}>
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';
        const bgColor = isSuccess ? '#065F46' : isError ? '#991B1B' : '#1E293B';
        const Icon = isSuccess ? CheckCircle2 : isError ? AlertCircle : Info;

        return (
          <div
            key={toast.id}
            style={{
              pointerEvents: 'auto',
              background: bgColor,
              color: '#FFFFFF',
              borderRadius: 8,
              padding: '12px 14px',
              boxShadow: '0 10px 25px -5px rgba(0,0,0,0.3), 0 8px 10px -6px rgba(0,0,0,0.2)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              animation: 'slideIn 0.2s ease-out'
            }}
          >
            <Icon size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>
                {toast.title}
              </div>
              <div style={{ fontSize: 12, opacity: 0.9, lineHeight: 1.4 }}>
                {toast.message}
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => removeToast(toast.id)}
              style={{
                background: 'none',
                border: 'none',
                color: '#FFFFFF',
                opacity: 0.7,
                cursor: 'pointer',
                padding: 2,
                display: 'flex',
                alignItems: 'center'
              }}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
};

/** Shared left branding panel */
const DEMO_PASSWORD = 'demo-password';

const DEMO_ROLES = [
  { role: 'Super Admin', name: 'Harsh Tripathi', initials: 'HT', email: 'admin@atlas.dev', tone: 'linear-gradient(135deg,#F26B1D,#B4470C)' },
  { role: 'CEO', name: 'Vikram Rao', initials: 'VR', email: 'vikram.rao@atlas.dev', tone: 'linear-gradient(135deg,#6E56CF,#3E2A8C)' },
  { role: 'HR', name: 'Meera Iyer', initials: 'MI', email: 'meera.iyer@atlas.dev', tone: 'linear-gradient(135deg,#0E8C83,#0A5F59)' },
  { role: 'Manager', name: 'Priya Nair', initials: 'PN', email: 'priya.nair@atlas.dev', tone: 'linear-gradient(135deg,#2F6FEB,#1D4AA8)' },
  { role: 'Employee', name: 'Ananya Deshpande', initials: 'AD', email: 'ananya.deshpande@atlas.dev', tone: 'linear-gradient(135deg,#D4457A,#962A54)' },
  { role: 'Intern', name: 'Dev Kapoor', initials: 'DK', email: 'dev.kapoor@atlas.dev', tone: 'linear-gradient(135deg,#B08A2E,#7A5E17)' },
];

const IST = 'Asia/Kolkata';

/** Live India time, the way a studio site shows its local clock. */
const IstClock: React.FC = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(t);
  }, []);
  const time = new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  const day = new Intl.DateTimeFormat('en-IN', { timeZone: IST, weekday: 'short', day: 'numeric', month: 'short' }).format(now);
  return (
    <span className="auth-clock">
      <span className="auth-clock-dot" aria-hidden />
      <span className="auth-clock-day">{day} · </span><b>{time}</b> IST
    </span>
  );
};

const FEATURES = [
  'Payroll with PF · PT · TDS',
  'State-wise leave rules',
  'Gazetted holiday calendar',
  'Clock-in from office or home',
  'OKRs & appraisals',
  'Hiring pipeline',
  'IST-native, en-IN everywhere',
  'Role-based access',
];

const LeftBrandPanel: React.FC<{ onHome: () => void }> = ({ onHome }) => {
  const today = new Intl.DateTimeFormat('en-IN', { timeZone: IST, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  return (
    <aside className="auth-stage">
      <div className="auth-stage-bg" aria-hidden />

      <header className="auth-stage-top">
        <button type="button" className="auth-home" onClick={onHome} aria-label="Back to the Atlas home page">
          <AtlasLogo size="lg" theme="dark" showBadge />
        </button>
        <IstClock />
      </header>

      <div className="auth-stage-copy">
        <h1 className="auth-display">
          <span className="ln"><span>The people OS</span></span>
          <span className="ln"><span>built for how <em>India</em></span></span>
          <span className="ln"><span>works.</span></span>
        </h1>
        <p>Attendance, leave, payroll, appraisals and hiring in one calm workspace your whole team will actually open.</p>
      </div>

      <div className="auth-preview" aria-hidden>
        <div className="auth-window">
          <div className="auth-window-bar">
            <i /><i /><i />
            <span>atlas / my-work</span>
          </div>
          <div className="auth-window-body">
            <div className="aw-greet">
              <div>
                <small>{today}</small>
                <strong>Namaste, Meera</strong>
              </div>
              <svg className="aw-ring" viewBox="0 0 44 44" width="46" height="46">
                <circle cx="22" cy="22" r="18" />
                <circle cx="22" cy="22" r="18" className="aw-ring-val" />
                <text x="22" y="26">92%</text>
              </svg>
            </div>
            <div className="aw-pay">
              <div className="aw-pay-top">
                <span>November payslip · credited</span>
                <b>₹1,42,860</b>
              </div>
              <div className="aw-bar"><span style={{ width: '74%' }} /><span style={{ width: '16%' }} /><span style={{ width: '10%' }} /></div>
              <div className="aw-legend"><span>Take-home 74%</span><span>TDS 16%</span><span>EPF + PT 10%</span></div>
            </div>
            <div className="aw-tiles">
              <div><small>Leave balance</small><b>14.5 <em>days</em></b></div>
              <div><small>This month</small><b>21 / 22 <em>days</em></b></div>
              <div><small>Next holiday</small><b>Christmas</b></div>
            </div>
          </div>
        </div>

        <div className="auth-float a">
          <span className="auth-float-av" style={{ background: 'linear-gradient(135deg,#0E8C83,#2CC4B8)' }}>MI</span>
          <div><b>Meera clocked in</b><small>Chennai · 09:04 IST · Office</small></div>
        </div>
        <div className="auth-float b">
          <span className="auth-float-ok"><CheckCircle2 size={15} /></span>
          <div><b>Earned leave approved</b><small>3 days · Priya, in 4 min</small></div>
        </div>
      </div>

      <footer className="auth-stage-foot">
        <div className="auth-marquee" aria-hidden>
          <div className="auth-marquee-track">
            {[...FEATURES, ...FEATURES].map((t, i) => <span key={i}>{t}</span>)}
          </div>
        </div>
        <div className="auth-signature">
          <ByHVT height={34} />
          <span>An HVT product</span>
        </div>
      </footer>
    </aside>
  );
};

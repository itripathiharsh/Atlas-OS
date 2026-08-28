import React, { useState } from 'react';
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
  Info
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { isSupabaseConfigured } from '../lib/supabase';
import { AtlasLogo } from '../components/AtlasLogo';

interface AuthScreensProps {
  screenType: 'login' | 'forgot' | 'reset' | 'setup' | 'invite';
  navigate: (path: string) => void;
  notice?: string | null;
}

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message: string;
}

export const AuthScreens: React.FC<AuthScreensProps> = ({ screenType, navigate, notice }) => {
  const { signIn, signUp } = useAuth();

  const [mode, setMode] = useState<'login' | 'signup'>(screenType === 'login' ? 'login' : 'login');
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

  // Confirmation email view
  if (confirmationSent) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', background: 'var(--atlas-auth-bg)' }}>
        <ToastContainer toasts={toasts} removeToast={removeToast} />
        <LeftBrandPanel />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: '48px 36px' }}>
          <div style={{ width: '100%', maxWidth: 440, textAlign: 'center' }}>
            <div style={{
              width: 72, height: 72, borderRadius: '50%',
              background: 'rgba(16, 185, 129, 0.12)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 24px'
            }}>
              <Mail size={36} color="var(--status-active)" />
            </div>

            <h2 style={{ fontSize: 24, color: 'var(--atlas-navy)', fontWeight: 700, marginBottom: 12 }}>
              Check your email inbox
            </h2>

            <p style={{ fontSize: 14.5, color: 'var(--atlas-text-body-muted)', lineHeight: 1.6, marginBottom: 16 }}>
              We've sent a verification link to <strong>{email}</strong>.
            </p>

            <div style={{
              background: 'var(--atlas-bg)',
              border: '1px solid #E2E8F0',
              borderRadius: 8,
              padding: '14px 16px',
              textAlign: 'left',
              fontSize: 13,
              color: 'var(--atlas-text-secondary)',
              marginBottom: 24,
              lineHeight: 1.6
            }}>
              <strong style={{ color: 'var(--atlas-navy)', display: 'block', marginBottom: 4 }}>Next Steps:</strong>
              1. Open the verification email in your inbox (or spam folder).<br />
              2. Click <strong>Confirm your mail</strong>.<br />
              3. Return here and sign in with your password.
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => { setConfirmationSent(false); setMode('login'); }}
                style={{ width: '100%', padding: '11px', fontSize: 14 }}
              >
                Go to Sign In
              </button>

              <button
                type="button"
                className="btn btn-outline"
                disabled={resending}
                onClick={handleResendLink}
                style={{ width: '100%', padding: '10px', fontSize: 13, gap: 6 }}
              >
                {resending ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Resending Link…</span>
                  </>
                ) : (
                  <>
                    <Send size={14} />
                    <span>Resend Verification Email</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', background: 'var(--atlas-auth-bg)', position: 'relative' }}>
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <LeftBrandPanel />

      {/* Right Form Panel */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          padding: '40px 32px',
          overflowY: 'auto'
        }}
      >
        <div style={{ width: '100%', maxWidth: 420 }}>
          {/* Header */}
          <div style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span className="badge badge-navy">Secure Workspace Access</span>
            </div>
            <h2 style={{ fontSize: 24, color: 'var(--atlas-navy)', fontWeight: 700 }}>
              {mode === 'login' ? 'Sign in to Atlas' : 'Create your Atlas account'}
            </h2>
            <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)', marginTop: 4 }}>
              {mode === 'login'
                ? 'Enter your work email and password to access your team workspace.'
                : 'Join your remote-first organisation workspace.'
              }
            </p>
          </div>

          {/* Auth configuration / provisioning notice (from AuthContext) */}
          {notice && (
            <div style={{
              padding: '12px 14px',
              borderRadius: 8,
              background: 'rgba(252, 163, 17, 0.12)',
              border: '1px solid rgba(252, 163, 17, 0.35)',
              color: '#92400E',
              fontSize: 13,
              marginBottom: 18,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              lineHeight: 1.5
            }}>
              <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{notice}</span>
            </div>
          )}

          {/* Success Banner */}
          {successInfo && (
            <div style={{
              padding: '12px 14px',
              borderRadius: 8,
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              color: 'var(--atlas-success-strong)',
              fontSize: 13,
              marginBottom: 18,
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}>
              <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
              <span>{successInfo}</span>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div style={{
              padding: '14px 16px',
              borderRadius: 8,
              background: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              color: 'var(--atlas-danger-strong)',
              fontSize: 13,
              marginBottom: 18
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, marginBottom: (isEmailNotConfirmed || isRateLimited || isSignupsDisabled) ? 6 : 0 }}>
                    {isEmailNotConfirmed ? 'Email verification required' : isRateLimited ? 'Supabase Email Rate Limit Exceeded' : isSignupsDisabled ? 'Email Signups are Disabled in Supabase' : error}
                  </div>
                  {isSignupsDisabled && (
                    <div style={{ fontSize: 12.5, color: 'var(--atlas-text-body-muted)', lineHeight: 1.5 }}>
                      The "Allow new users to sign up" toggle is currently turned OFF in your Supabase project.
                      <div style={{ marginTop: 6, color: 'var(--atlas-navy)', fontWeight: 600 }}>
                        💡 To fix this in Supabase:
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>
                        In <strong>Supabase Dashboard</strong> &gt; <strong>Authentication</strong> &gt; <strong>Providers</strong> &gt; <strong>Email</strong>:<br />
                        • Keep <strong>"Enable Email provider"</strong> = <strong>ON</strong><br />
                        • Keep <strong>"Allow new users to sign up"</strong> = <strong>ON</strong><br />
                        • Turn <strong>"Confirm email"</strong> = <strong>OFF</strong>
                      </span>
                    </div>
                  )}
                  {isRateLimited && (
                    <div style={{ fontSize: 12.5, color: 'var(--atlas-text-body-muted)', lineHeight: 1.5 }}>
                      Supabase's default shared mail server limits confirmation emails to ~3 per hour.
                      <div style={{ marginTop: 6, color: 'var(--atlas-navy)', fontWeight: 600 }}>
                        💡 To allow instant signups without rate limits:
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>
                        In your <strong>Supabase Dashboard</strong> &gt; <strong>Authentication</strong> &gt; <strong>Providers</strong> &gt; <strong>Email</strong>, turn off <strong>"Confirm email"</strong>.
                      </span>
                    </div>
                  )}
                  {isEmailNotConfirmed && (
                    <div style={{ fontSize: 12.5, color: 'var(--atlas-text-body-muted)', lineHeight: 1.5 }}>
                      Your email <strong>{email}</strong> has not been confirmed yet. Please verify your email using the link sent to your inbox.
                      <div style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          onClick={handleResendLink}
                          disabled={resending}
                          style={{
                            background: 'var(--atlas-navy)',
                            color: 'var(--atlas-white)',
                            border: 'none',
                            borderRadius: 4,
                            padding: '4px 10px',
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          {resending ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                          <span>Resend verification email</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Main Auth Form */}
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {mode === 'signup' && (
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Full Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Harsh Sharma"
                  autoComplete="name"
                  required
                  style={{
                    width: '100%', padding: '10px 12px', borderRadius: 6,
                    border: error && !name.trim() ? '1.5px solid #EF4444' : '1px solid var(--atlas-grey)',
                    fontSize: 13.5, outline: 'none'
                  }}
                />
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                Work Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                autoComplete="email"
                required
                style={{
                  width: '100%', padding: '10px 12px', borderRadius: 6,
                  border: error ? '1.5px solid #EF4444' : '1px solid var(--atlas-grey)',
                  fontSize: 13.5, outline: 'none'
                }}
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)' }}>
                  Password
                </label>
                {mode === 'login' && (
                  <span
                    onClick={() => navigate('/forgot')}
                    style={{ fontSize: 12, color: 'var(--atlas-navy)', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Forgot?
                  </span>
                )}
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  style={{
                    width: '100%', padding: '10px 38px 10px 12px', borderRadius: 6,
                    border: error && !isEmailNotConfirmed ? '1.5px solid #EF4444' : '1px solid var(--atlas-grey)',
                    fontSize: 13.5, outline: 'none'
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--atlas-text-muted)'
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading || !isSupabaseConfigured}
              style={{ width: '100%', padding: '11px', marginTop: 4, gap: 8, opacity: (loading || !isSupabaseConfigured) ? 0.7 : 1, fontSize: 14 }}
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" style={{ animation: 'spin 1s linear infinite' }} />
                  <span>{mode === 'login' ? 'Signing In…' : 'Creating Account…'}</span>
                </>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Sign In to Workspace' : 'Create Account'}</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>

          {/* Toggle login / signup */}
          <div style={{ marginTop: 20, textAlign: 'center' }}>
            <span style={{ fontSize: 13, color: 'var(--atlas-text-secondary)' }}>
              {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
            </span>
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'signup' : 'login');
                setError(null);
                setSuccessInfo(null);
              }}
              style={{
                background: 'none', border: 'none', padding: 0,
                fontSize: 13, color: 'var(--atlas-navy)', fontWeight: 700, cursor: 'pointer'
              }}
            >
              {mode === 'login' ? 'Sign Up' : 'Sign In'}
            </button>
          </div>

          <div style={{ marginTop: 28, textAlign: 'center' }}>
            <span style={{ fontSize: 11.5, color: 'var(--atlas-text-muted)' }}>
              Protected by Enterprise Zero-Trust Security Protocol
            </span>
          </div>
        </div>
      </div>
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
const LeftBrandPanel: React.FC = () => (
  <div
    style={{
      flex: 1,
      backgroundColor: '#14213D',
      backgroundImage: 'linear-gradient(135deg, #14213D 0%, #0B1323 100%)',
      color: '#FFFFFF',
      padding: '48px 56px',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      position: 'relative',
      overflow: 'hidden'
    }}
  >
    <div>
      <div style={{ marginBottom: 48 }}>
        <AtlasLogo size="xl" theme="dark" />
      </div>

      <h1 style={{ fontSize: 36, color: '#FFFFFF', lineHeight: 1.2, marginBottom: 16, fontWeight: 700 }}>
        The internal operating system for remote-first organisations.
      </h1>
      <p className="font-editorial" style={{ fontSize: 16, color: 'rgba(255,255,255,0.85)', lineHeight: 1.7, maxWidth: 500 }}>
        One unified workspace bringing together people, strategic projects, active decisions, institutional knowledge, and AI intelligence.
      </p>
    </div>

    <div style={{ display: 'flex', gap: 16, borderTop: '1px solid rgba(255,255,255,0.15)', paddingTop: 20 }}>
      <span className="badge" style={{ background: 'rgba(255,255,255,0.1)', color: '#FFFFFF' }}>Zero Friction</span>
      <span className="badge" style={{ background: 'rgba(255,255,255,0.1)', color: '#FFFFFF' }}>Institutional Memory</span>
      <span className="badge" style={{ background: 'rgba(252, 163, 17, 0.25)', color: '#FCA311' }}>SOC2 Certified</span>
    </div>
  </div>
);

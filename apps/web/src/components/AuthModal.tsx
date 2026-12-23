'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Loader2, LogOut, Mail, ShieldCheck, X } from 'lucide-react';

export type AuthModalMode = 'signin' | 'signup' | 'forgot' | 'reset';

interface AuthModalProps {
  open: boolean;
  dbConfigured: boolean;
  googleConfigured: boolean;
  userEmail: string | null;
  accessToken: string | null;
  initialMode?: AuthModalMode;
  initialResetToken?: string;
  initialError?: string | null;
  onClose: () => void;
  onAuthChanged: (accessToken: string | null, email: string | null) => void;
}

export function AuthModal({
  open,
  dbConfigured,
  googleConfigured,
  userEmail,
  accessToken,
  initialMode = 'signin',
  initialResetToken = '',
  initialError = null,
  onClose,
  onAuthChanged,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialResetToken ? 'reset' : initialMode);
      setResetToken(initialResetToken);
      setError(initialError ?? null);
      setNotice(null);
    }
  }, [open, initialMode, initialResetToken, initialError]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!dbConfigured) return;
    setLoading(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === 'forgot') {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = (await res.json()) as { message?: string; error?: string };
        if (!res.ok) throw new Error(data.error || 'Could not start password reset');
        setNotice(
          data.message || 'If an account matches that email, a reset link has been sent.'
        );
        return;
      }

      if (mode === 'reset') {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: resetToken, password }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) throw new Error(data.error || 'Could not reset password');
        setNotice('Password updated! You can now sign in with your new password.');
        setPassword('');
        setMode('signin');
        return;
      }

      const endpoint = mode === 'signin' ? '/api/auth/login' : '/api/auth/register';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          ...(mode === 'signup' && name.trim() ? { name: name.trim() } : {}),
        }),
      });

      const data = (await res.json()) as {
        user?: { email: string };
        token?: string;
        error?: string;
      };

      if (!res.ok) throw new Error(data.error || 'Authentication failed');
      onAuthChanged(data.token ?? null, data.user?.email ?? null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  function handleGoogleClick() {
    setError(null);
    if (!googleConfigured) {
      setError(
        'Google Sign-In is not configured on this server yet (requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).'
      );
      return;
    }
    window.location.href = '/api/auth/google';
  }

  async function handleSignOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    onAuthChanged(null, null);
    onClose();
  }

  function handleCopyToken() {
    if (!accessToken) return;
    navigator.clipboard.writeText(accessToken);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#CBD5E1]/40 bg-white text-[#0F172A] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#2A3F66] bg-[#14264A] px-6 py-4 text-white">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#A9C0F5]" />
            <h2 className="text-base font-semibold">Recallify Account &amp; Sync</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in modal"
            className="rounded-lg p-1 text-[#A9C0F5] hover:bg-[#243B6B]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {!dbConfigured ? (
            <div className="space-y-2 rounded-xl border border-[#CBD5E1]/35 bg-white/75 p-4 text-xs text-[#0F172A]">
              <p className="font-bold text-[#1E293B]">Guest Workspace Mode</p>
              <p className="leading-relaxed text-[#475569]">
                Your notes and screenshots stay private in this browser. Cloud account sync is not
                enabled on this server yet.
              </p>
            </div>
          ) : userEmail ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#CBD5E1]/30 bg-white/75 p-4 text-sm text-[#475569]">
                Signed in as <strong className="text-[#0F172A]">{userEmail}</strong>
              </div>

              {accessToken && (
                <div className="flex items-center justify-between rounded-xl border border-[#CBD5E1]/30 bg-white/75 px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-[#475569]">Extension &amp; Shortcut API Token</span>
                  <button
                    onClick={handleCopyToken}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#14264A] px-2.5 py-1 font-medium text-white hover:bg-[#243B6B]"
                  >
                    {copiedToken ? (
                      <Check className="h-3.5 w-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedToken ? 'Copied' : 'Copy Token'}
                  </button>
                </div>
              )}

              <button
                onClick={handleSignOut}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 py-2.5 text-sm font-semibold text-rose-800 hover:bg-rose-100"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {(mode === 'signin' || mode === 'signup') && (
                <>
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#CBD5E1]/40 bg-slate-50 p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setError(null);
                        setNotice(null);
                      }}
                      className={`rounded-lg py-1.5 font-semibold transition ${
                        mode === 'signin' ? 'bg-[#14264A] text-white' : 'text-[#475569]'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signup');
                        setError(null);
                        setNotice(null);
                      }}
                      className={`rounded-lg py-1.5 font-semibold transition ${
                        mode === 'signup' ? 'bg-[#14264A] text-white' : 'text-[#475569]'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleClick}
                    className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-50"
                  >
                    <GoogleMark />
                    Continue with Google
                  </button>

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-1 border-t border-slate-200" />
                    <span className="px-3 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                      or with email
                    </span>
                    <div className="flex-1 border-t border-slate-200" />
                  </div>
                </>
              )}

              {(mode === 'forgot' || mode === 'reset') && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                    setNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F6FEB] hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Sign In
                </button>
              )}

              <form onSubmit={handleSubmit} className="space-y-3">
                {mode === 'signup' && (
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name (optional)"
                    className="w-full rounded-xl border border-[#CBD5E1]/60 bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2F6FEB] focus:outline-none"
                  />
                )}

                {mode !== 'reset' && (
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full rounded-xl border border-[#CBD5E1]/60 bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2F6FEB] focus:outline-none"
                  />
                )}

                {mode === 'reset' && (
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Reset token from email"
                    className="w-full rounded-xl border border-[#CBD5E1]/60 bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2F6FEB] focus:outline-none"
                  />
                )}

                {mode !== 'forgot' && (
                  <div className="space-y-1.5">
                    <input
                      type="password"
                      required
                      minLength={mode === 'signin' ? 1 : 6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === 'reset'
                          ? 'New password (min 6 chars)'
                          : 'Password (min 6 chars)'
                      }
                      className="w-full rounded-xl border border-[#CBD5E1]/60 bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2F6FEB] focus:outline-none"
                    />
                    {mode === 'signin' && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setMode('forgot');
                            setError(null);
                            setNotice(null);
                          }}
                          className="text-xs font-medium text-[#2F6FEB] hover:underline"
                        >
                          Forgot password?
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {error && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {error}
                  </div>
                )}
                {notice && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                    {notice}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#14264A] py-2.5 text-sm font-semibold text-white ring-1 ring-[#14264A] hover:bg-[#1E3668] disabled:opacity-60"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : mode === 'forgot' ? (
                    <Mail className="h-4 w-4" />
                  ) : null}
                  {mode === 'signin'
                    ? 'Sign In'
                    : mode === 'signup'
                      ? 'Create Account'
                      : mode === 'forgot'
                        ? 'Send Reset Link'
                        : 'Update Password'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.02v3.14C3.03 21.18 7.21 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.03 14.04A7.18 7.18 0 0 1 4.65 12c0-.71.13-1.4.38-2.04V6.82H1.02A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.02 5.18l4.01-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.82 1.02 6.82l4.01 3.14c.98-2.94 3.73-5.21 6.97-5.21Z"
      />
    </svg>
  );
}

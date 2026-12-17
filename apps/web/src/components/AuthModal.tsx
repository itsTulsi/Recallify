'use client';

import { useState } from 'react';
import { Check, Copy, Loader2, LogOut, ShieldCheck, X } from 'lucide-react';

interface AuthModalProps {
  open: boolean;
  dbConfigured: boolean;
  userEmail: string | null;
  accessToken: string | null;
  onClose: () => void;
  onAuthChanged: (accessToken: string | null, email: string | null) => void;
}

export function AuthModal({
  open,
  dbConfigured,
  userEmail,
  accessToken,
  onClose,
  onAuthChanged,
}: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!dbConfigured) return;
    setLoading(true);
    setError(null);

    try {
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
          <button onClick={onClose} className="rounded-lg p-1 text-[#A9C0F5] hover:bg-[#243B6B]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {!dbConfigured ? (
            <div className="space-y-2 rounded-xl border border-[#CBD5E1]/35 bg-white/75 p-4 text-xs text-[#0F172A]">
              <p className="font-bold text-[#1E293B]">PostgreSQL Database Not Configured Yet</p>
              <p className="leading-relaxed text-[#475569]">
                Recallify is running in <strong>Local-First Workspace Mode</strong> using IndexedDB.
                To enable Docker PostgreSQL + <code>pgvector</code> sync and user accounts, start Postgres with{' '}
                <code>docker compose up -d</code> and set <code>DATABASE_URL</code> and{' '}
                <code>AUTH_JWT_SECRET</code> in <code>apps/web/.env.local</code>.
              </p>
            </div>
          ) : userEmail ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#CBD5E1]/30 bg-white/75 p-4 text-sm text-[#475569]">
                Signed in as <strong className="text-[#0F172A]">{userEmail}</strong>
              </div>

              {accessToken && (
                <div className="flex items-center justify-between rounded-xl border border-[#CBD5E1]/30 bg-white/75 px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-[#475569]">Chrome Extension API Token</span>
                  <button
                    onClick={handleCopyToken}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#14264A] px-2.5 py-1 font-medium text-white hover:bg-[#243B6B]"
                  >
                    {copiedToken ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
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
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#CBD5E1]/30 bg-white/60 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setMode('signin')}
                  className={`rounded-lg py-1.5 font-semibold transition ${
                    mode === 'signin' ? 'bg-[#14264A] text-white' : 'text-[#475569]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className={`rounded-lg py-1.5 font-semibold transition ${
                    mode === 'signup' ? 'bg-[#14264A] text-white' : 'text-[#475569]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {mode === 'signup' && (
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name (optional)"
                  className="w-full rounded-xl border border-[#CBD5E1]/40 bg-white/85 px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2F6FEB] focus:bg-white focus:outline-none"
                />
              )}

              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full rounded-xl border border-[#CBD5E1]/40 bg-white/85 px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2F6FEB] focus:bg-white focus:outline-none"
              />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 chars)"
                className="w-full rounded-xl border border-[#CBD5E1]/40 bg-white/85 px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2F6FEB] focus:bg-white focus:outline-none"
              />

              {error && <div className="text-xs font-medium text-rose-700">{error}</div>}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#14264A] py-2.5 text-sm font-semibold text-white ring-1 ring-[#14264A] hover:bg-[#1E3668] disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'signin' ? 'Sign In' : 'Create Account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

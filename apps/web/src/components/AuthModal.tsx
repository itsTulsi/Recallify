'use client';

import { useState } from 'react';
import { createBrowserSupabaseClient, isSupabaseConfigured } from '@recallify/db';
import { Loader2, LogOut, ShieldCheck, X } from 'lucide-react';

interface AuthModalProps {
  open: boolean;
  userEmail: string | null;
  onClose: () => void;
  onAuthChanged: (accessToken: string | null, email: string | null) => void;
}

export function AuthModal({ open, userEmail, onClose, onAuthChanged }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const configured = isSupabaseConfigured();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!configured) return;
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const supabase = createBrowserSupabaseClient();
      if (mode === 'signin') {
        const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
        onAuthChanged(data.session?.access_token ?? null, data.user?.email ?? null);
        onClose();
      } else {
        const { data, error: err } = await supabase.auth.signUp({ email, password });
        if (err) throw err;
        if (data.session) {
          onAuthChanged(data.session.access_token, data.user?.email ?? null);
          onClose();
        } else {
          setMessage('Check your email for a confirmation link to finish signing up.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOut() {
    if (!configured) return;
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    onAuthChanged(null, null);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-[#262f49] bg-[#121624] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-400" />
            <h2 className="text-base font-semibold text-white">Cloud Sync Account</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {!configured ? (
          <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
            <p className="font-semibold">Supabase Cloud Not Configured Yet</p>
            <p className="leading-relaxed text-amber-100/80">
              Recallify is currently running in <strong>Local-First Workspace Mode</strong> using IndexedDB and local/cloud AI.
              To enable multi-device cloud sync and pgvector search, add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to <code>apps/web/.env.local</code> and apply{' '}
              <code>supabase/migrations/0001_initial_schema.sql</code>.
            </p>
          </div>
        ) : userEmail ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#242c44] bg-[#161c2e] p-4 text-sm text-slate-300">
              Signed in as <strong className="text-white">{userEmail}</strong>
            </div>
            <button
              onClick={handleSignOut}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 py-2.5 text-sm font-medium text-rose-300 hover:bg-rose-500/20"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#0d101b] p-1 text-xs">
              <button
                type="button"
                onClick={() => setMode('signin')}
                className={`rounded-lg py-1.5 font-medium ${mode === 'signin' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode('signup')}
                className={`rounded-lg py-1.5 font-medium ${mode === 'signup' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}
              >
                Sign Up
              </button>
            </div>

            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 6 chars)"
              className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
            />

            {error && <div className="text-xs text-rose-400">{error}</div>}
            {message && <div className="text-xs text-emerald-400">{message}</div>}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'signin' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

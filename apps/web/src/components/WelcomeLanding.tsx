'use client';

import { useState } from 'react';
import {
  BookOpen,
  Brain,
  Camera,
  CheckCircle2,
  Loader2,
  LogIn,
  MessageSquareText,
  Sparkles,
} from 'lucide-react';

interface WelcomeLandingProps {
  userEmail: string | null;
  onTrySample: () => Promise<void>;
  onCaptureOwn: () => void;
  onOpenAuth: () => void;
}

export function WelcomeLanding({
  userEmail,
  onTrySample,
  onCaptureOwn,
  onOpenAuth,
}: WelcomeLandingProps) {
  const [trying, setTrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleTrySample() {
    setTrying(true);
    setError(null);
    try {
      await onTrySample();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sample screenshot.');
    } finally {
      setTrying(false);
    }
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-6 md:px-8 md:py-10">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-line bg-white p-6 shadow-sm md:p-10">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full bg-chip px-3 py-1 text-xs font-semibold text-navy">
                <Sparkles className="h-3.5 w-3.5 text-accent" />
                Personal Digital Memory &amp; Visual Study OS
              </div>

              <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl md:text-4xl">
                Save any screenshot, formula, or lecture slide. Recall it in seconds.
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                Recallify reads diagrams and screenshots with multimodal AI, turns formulas into clean math,
                organizes notes into notebooks automatically, and helps you revise daily with flashcards and
                Q&amp;A chat.
              </p>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleTrySample}
                  disabled={trying}
                  className="inline-flex items-center gap-2 rounded-xl bg-navy px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-navy-hi disabled:opacity-60"
                >
                  {trying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {trying ? 'Analyzing sample screenshot…' : 'Try with a sample screenshot'}
                </button>

                <button
                  type="button"
                  onClick={onCaptureOwn}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-ink transition hover:border-accent"
                >
                  <Camera className="h-4 w-4 text-accent" />
                  Capture your own
                </button>

                {!userEmail && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-3 text-sm font-semibold text-navy transition hover:bg-canvas"
                  >
                    <LogIn className="h-4 w-4" />
                    Sign in to sync
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Works privately in guest mode
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  LaTeX math &amp; error troubleshooting
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Chrome extension &amp; mobile PWA
                </span>
              </div>
            </div>

            {/* Live mini-demo preview card */}
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-line bg-canvas p-3.5 shadow-inner">
                <div className="mb-2.5 flex items-center justify-between text-xs font-semibold text-navy">
                  <span>Live Study Demo Preview</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-accent shadow-2xs">
                    AI Visual Study
                  </span>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/sample-diagram.png"
                  alt="Sample Physics Inclined Plane Diagram"
                  className="w-full rounded-xl border border-line bg-white object-cover"
                />
                <div className="mt-3 space-y-1.5 rounded-xl border border-line bg-white p-3 text-xs text-ink">
                  <div className="font-semibold text-navy">What Recallify extracts automatically:</div>
                  <p className="text-muted">
                    • Explains force components (<strong>N = mg cos θ</strong>, <strong>F = mg sin θ</strong>)
                  </p>
                  <p className="text-muted">
                    • Flags common exam mistakes &amp; files into <strong>Research</strong>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3-step capabilities */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-line bg-white p-5 shadow-2xs">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-chip text-accent">
              <BookOpen className="h-5 w-5" />
            </div>
            <h2 className="text-base font-bold text-ink">1. Capture anything</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Snap screenshots, paste error logs, clip webpages, or upload PDF lecture slides in one place.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-white p-5 shadow-2xs">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-chip text-accent">
              <MessageSquareText className="h-5 w-5" />
            </div>
            <h2 className="text-base font-bold text-ink">2. Ask your memories</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Search by meaning or ask natural questions and jump directly to the saved note or diagram.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-white p-5 shadow-2xs">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-chip text-accent">
              <Brain className="h-5 w-5" />
            </div>
            <h2 className="text-base font-bold text-ink">3. Revise &amp; ace exams</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Turn screenshots into spaced-repetition flashcards and generate notebook formula sheets before exams.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

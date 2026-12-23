'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReviewRating } from '@recallify/shared';
import { motion, useMotionValue, useTransform } from 'motion/react';
import { RichMarkdown } from '@/components/RichMarkdown';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { LocalCapture } from '@/lib/local-db';
import {
  Brain,
  CheckCircle2,
  Eye,
  ExternalLink,
  HelpCircle,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';

const RATINGS: Array<{ rating: ReviewRating; label: string; hint: string; cls: string }> = [
  { rating: 'again', label: 'Again', hint: '1d', cls: 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100' },
  { rating: 'hard', label: 'Hard', hint: 'Shorter', cls: 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100' },
  { rating: 'good', label: 'Good', hint: 'Standard', cls: 'border-accent/40 bg-accent-soft text-navy hover:border-accent' },
  { rating: 'easy', label: 'Easy', hint: 'Longer', cls: 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100' },
];

export default function RevisePage() {
  const params = useSearchParams();
  const captureFilter = params.get('capture');

  const {
    captures,
    flashcards,
    dueFlashcardsCount,
    createFlashcards,
    reviewFlashcard,
    removeFlashcard,
    openComposer,
  } = useWorkspace();

  const [practiceAll, setPracticeAll] = useState(Boolean(captureFilter));
  const [revealed, setRevealed] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [busyCaptureId, setBusyCaptureId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cardIndex, setCardIndex] = useState(0);

  const dragX = useMotionValue(0);
  const rotate = useTransform(dragX, [-180, 0, 180], [-8, 0, 8]);
  const knowOpacity = useTransform(dragX, [25, 110], [0, 1]);
  const againOpacity = useTransform(dragX, [-110, -25], [1, 0]);

  const deck = useMemo(() => {
    const base = captureFilter
      ? flashcards.filter((f) => f.capture_id === captureFilter)
      : flashcards;
    if (practiceAll) return base;
    const now = Date.now();
    return base.filter((f) => new Date(f.next_review_at).getTime() <= now);
  }, [flashcards, captureFilter, practiceAll]);

  const current = deck[cardIndex % Math.max(1, deck.length)] ?? null;

  async function handleGenerateFromCapture(capture: LocalCapture) {
    setBusyCaptureId(capture.id);
    setError(null);
    try {
      await createFlashcards(capture, 4);
      setPracticeAll(false);
      setRevealed(false);
      setCardIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate flashcards.');
    } finally {
      setBusyCaptureId(null);
    }
  }

  async function handleRate(rating: ReviewRating) {
    if (!current) return;
    setRevealed(false);
    setShowHint(false);
    await reviewFlashcard(current, rating);
    if (practiceAll) {
      setCardIndex((idx) => (idx + 1 >= deck.length ? 0 : idx + 1));
    } else {
      setCardIndex(0);
    }
  }

  const capturesWithoutCards = useMemo(() => {
    const covered = new Set(flashcards.map((f) => f.capture_id));
    return captures.filter((c) => !covered.has(c.id)).slice(0, 6);
  }, [captures, flashcards]);

  return (
    <div className="h-full overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Daily Revision Banner */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line bg-white p-6 shadow-xs">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy text-white">
              <Brain className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-ink">
                {dueFlashcardsCount > 0
                  ? `${dueFlashcardsCount} ${dueFlashcardsCount === 1 ? 'thing' : 'things'} to revise today`
                  : flashcards.length > 0
                    ? 'All caught up for today!'
                    : 'Spaced Revision Flashcards'}
              </h1>
              <p className="text-sm text-muted">
                {flashcards.length} total {flashcards.length === 1 ? 'card' : 'cards'} generated from your
                notes and screenshots.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {captureFilter && (
              <Link
                href="/revise"
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:border-accent"
              >
                Show all decks
              </Link>
            )}
            {flashcards.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPracticeAll((v) => !v);
                  setCardIndex(0);
                  setRevealed(false);
                }}
                className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  practiceAll
                    ? 'border-navy bg-navy text-white'
                    : 'border-slate-300 bg-white text-ink hover:border-accent'
                }`}
              >
                {practiceAll ? 'Due Today Only' : 'Practice All Cards'}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        {/* Active Quiz Card (Swipe right = Know it, left = Again) */}
        {current ? (
          <motion.section
            key={current.id}
            style={{ x: dragX, rotate }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.65}
            onDragEnd={(_, info) => {
              if (info.offset.x > 95 || info.velocity.x > 450) {
                dragX.set(0);
                void handleRate('good');
              } else if (info.offset.x < -95 || info.velocity.x < -450) {
                dragX.set(0);
                void handleRate('again');
              }
            }}
            className="relative cursor-grab overflow-hidden rounded-3xl border border-line bg-white shadow-sm active:cursor-grabbing"
          >
            {/* Swipe Gesture Feedback Badges */}
            <motion.div
              style={{ opacity: knowOpacity }}
              className="pointer-events-none absolute right-6 top-14 z-20 rotate-12 rounded-xl border-2 border-emerald-500 bg-emerald-500/15 px-3 py-1 text-xs font-extrabold tracking-wider text-emerald-700 dark:text-emerald-300"
            >
              KNOW IT ✓
            </motion.div>
            <motion.div
              style={{ opacity: againOpacity }}
              className="pointer-events-none absolute left-6 top-14 z-20 -rotate-12 rounded-xl border-2 border-rose-500 bg-rose-500/15 px-3 py-1 text-xs font-extrabold tracking-wider text-rose-700 dark:text-rose-300"
            >
              AGAIN ↺
            </motion.div>
            <div className="flex items-center justify-between border-b border-line bg-canvas/60 px-6 py-3 text-xs text-muted">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-navy">
                  Card {Math.min(cardIndex + 1, deck.length)} of {deck.length}
                </span>
                {current.capture_title && (
                  <>
                    <span>·</span>
                    <Link
                      href={`/?capture=${encodeURIComponent(current.capture_id)}`}
                      className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
                    >
                      {current.capture_title}
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Delete this flashcard?')) {
                    void removeFlashcard(current.id);
                    setRevealed(false);
                    setCardIndex(0);
                  }
                }}
                title="Delete card"
                className="rounded-lg p-1.5 text-muted transition hover:bg-white hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-6 p-6 md:p-8">
              <div className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-accent">Prompt</div>
                <div className="text-lg font-semibold leading-relaxed text-ink">
                  <RichMarkdown content={current.question} />
                </div>

                {current.hint && !revealed && (
                  <div>
                    {showHint ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                        <strong>Hint:</strong> {current.hint}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowHint(true)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-accent"
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                        Show hint
                      </button>
                    )}
                  </div>
                )}
              </div>

              {!revealed ? (
                <button
                  type="button"
                  onClick={() => setRevealed(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-navy px-5 py-3 text-sm font-semibold text-white transition hover:bg-navy-hi"
                >
                  <Eye className="h-4 w-4" />
                  Reveal Answer
                </button>
              ) : (
                <div className="space-y-5 border-t border-line pt-5">
                  <div>
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                      Answer
                    </div>
                    <div className="rounded-2xl border border-line bg-canvas/70 p-4 text-sm text-ink">
                      <RichMarkdown content={current.answer} />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-muted">
                      <span>How well did you recall this?</span>
                      <span>Swipe right for Know it · left for Again</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {RATINGS.map((r) => (
                        <button
                          key={r.rating}
                          type="button"
                          onClick={() => handleRate(r.rating)}
                          className={`rounded-xl border px-3 py-2.5 text-center transition ${r.cls}`}
                        >
                          <div className="text-sm font-bold">{r.label}</div>
                          <div className="text-[11px] opacity-80">{r.hint}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.section>
        ) : flashcards.length > 0 ? (
          <section className="rounded-3xl border border-line bg-white p-8 text-center shadow-xs">
            <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-600" />
            <h2 className="text-lg font-bold text-ink">Today&apos;s revision queue is complete!</h2>
            <p className="mt-1 text-sm text-muted">
              Check back tomorrow as spaced repetition intervals become due, or practice any deck now.
            </p>
            <button
              type="button"
              onClick={() => {
                setPracticeAll(true);
                setCardIndex(0);
              }}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy-hi"
            >
              <RotateCcw className="h-4 w-4" />
              Practice all {flashcards.length} cards
            </button>
          </section>
        ) : null}

        {/* Generate Flashcards from Saved Memories */}
        <section className="rounded-3xl border border-line bg-white p-6 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">Turn saved screenshots &amp; notes into quiz cards</h2>
              <p className="text-xs text-muted">
                Pick any saved memory below to auto-generate active recall flashcards.
              </p>
            </div>
          </div>

          {captures.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-canvas p-6 text-center">
              <p className="text-sm text-muted">Save a screenshot or note first to generate flashcards.</p>
              <button
                type="button"
                onClick={() => openComposer('screenshot')}
                className="mt-3 rounded-xl bg-navy px-4 py-2 text-xs font-semibold text-white hover:bg-navy-hi"
              >
                Capture Memory
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(capturesWithoutCards.length > 0 ? capturesWithoutCards : captures.slice(0, 6)).map(
                (cap) => {
                  const existingCount = flashcards.filter((f) => f.capture_id === cap.id).length;
                  const busy = busyCaptureId === cap.id;
                  return (
                    <div
                      key={cap.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-canvas/50 p-3.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-ink">{cap.title}</div>
                        <div className="text-xs text-muted">
                          {existingCount > 0 ? `${existingCount} cards created` : cap.type}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleGenerateFromCapture(cap)}
                        disabled={busy}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-navy px-3 py-2 text-xs font-semibold text-white transition hover:bg-navy-hi disabled:opacity-60"
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        {existingCount > 0 ? 'Add more' : 'Create cards'}
                      </button>
                    </div>
                  );
                }
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

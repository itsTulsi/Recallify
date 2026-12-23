'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { CaptureType } from '@recallify/shared';
import { motion } from 'motion/react';
import { RichMarkdown } from '@/components/RichMarkdown';
import { TYPE_META } from '@/lib/capture-ui';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RotateCw,
  Sigma,
  XCircle,
} from 'lucide-react';

export interface GenerativeFlashcardsPayload {
  topic: string;
  cards: Array<{ question: string; answer: string; hint?: string | null }>;
}

export interface GenerativeQuizPayload {
  title: string;
  questions: Array<{
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>;
}

export interface GenerativeFormulaPayload {
  title: string;
  formulaLatex: string;
  variables?: string[];
  whenToUse: string;
  commonMistake?: string | null;
}

export interface GenerativeSourcesPayload {
  sources: Array<{ id: string; title: string; type: CaptureType; snippet: string }>;
}

export function InteractiveFlashcardsCard({ data }: { data: GenerativeFlashcardsPayload }) {
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const cards = data.cards ?? [];
  const current = cards[idx];
  if (!current) return null;

  return (
    <div className="my-2 overflow-hidden rounded-2xl border border-line bg-white shadow-xs">
      <div className="flex items-center justify-between border-b border-line bg-canvas/80 px-4 py-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-bold text-navy">
          <Brain className="h-4 w-4 text-accent" />
          Flashcards · {data.topic}
        </span>
        <span className="font-medium text-muted">
          {idx + 1} / {cards.length}
        </span>
      </div>

      <div className="p-4">
        <motion.button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          whileTap={{ scale: 0.99 }}
          className="w-full rounded-xl border border-line bg-canvas/60 p-5 text-left transition hover:border-accent"
        >
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-accent">
            <span>{flipped ? 'Answer' : 'Prompt — tap to flip'}</span>
            <RotateCw className="h-3.5 w-3.5" />
          </div>
          <div className="text-sm font-medium text-ink">
            <RichMarkdown content={flipped ? current.answer : current.question} />
          </div>
          {!flipped && current.hint && (
            <p className="mt-2 text-xs text-muted">Hint: {current.hint}</p>
          )}
        </motion.button>

        {cards.length > 1 && (
          <div className="mt-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setFlipped(false);
                setIdx((i) => (i - 1 + cards.length) % cards.length);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-ink hover:border-accent"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              onClick={() => {
                setFlipped(false);
                setIdx((i) => (i + 1) % cards.length);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-navy px-2.5 py-1 text-xs font-semibold text-white hover:bg-navy-hi"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function InteractiveQuizCard({ data }: { data: GenerativeQuizPayload }) {
  const [selected, setSelected] = useState<Record<number, number>>({});
  const questions = data.questions ?? [];
  if (questions.length === 0) return null;

  const answeredCount = Object.keys(selected).length;
  const correctCount = questions.reduce(
    (sum, q, idx) => (selected[idx] === q.correctIndex ? sum + 1 : sum),
    0
  );

  return (
    <div className="my-2 overflow-hidden rounded-2xl border border-line bg-white shadow-xs">
      <div className="flex items-center justify-between border-b border-line bg-canvas/80 px-4 py-2.5 text-xs">
        <span className="font-bold text-navy">Quick Quiz · {data.title}</span>
        {answeredCount > 0 && (
          <span className="rounded-full bg-chip px-2.5 py-0.5 font-semibold text-navy">
            Score {correctCount}/{questions.length}
          </span>
        )}
      </div>

      <div className="divide-y divide-line">
        {questions.map((q, qIdx) => {
          const picked = selected[qIdx];
          const hasPicked = picked !== undefined;
          return (
            <div key={qIdx} className="space-y-2.5 p-4">
              <div className="text-sm font-semibold text-ink">
                <RichMarkdown content={`${qIdx + 1}. ${q.question}`} />
              </div>

              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {q.options.map((opt, oIdx) => {
                  const isCorrect = oIdx === q.correctIndex;
                  const isPicked = picked === oIdx;
                  let cls = 'border-line bg-canvas/50 text-ink hover:border-accent';
                  if (hasPicked) {
                    if (isCorrect) cls = 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200';
                    else if (isPicked) cls = 'border-rose-400 bg-rose-50 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200';
                  }

                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={hasPicked}
                      onClick={() => setSelected((prev) => ({ ...prev, [qIdx]: oIdx }))}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${cls}`}
                    >
                      <span>{opt}</span>
                      {hasPicked && isCorrect && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                      {hasPicked && isPicked && !isCorrect && <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />}
                    </button>
                  );
                })}
              </div>

              {hasPicked && q.explanation && (
                <div className="rounded-xl border border-line bg-canvas/60 px-3 py-2 text-xs text-muted">
                  <RichMarkdown content={q.explanation} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function InteractiveFormulaCard({ data }: { data: GenerativeFormulaPayload }) {
  const latexBlock = `$$\n${data.formulaLatex}\n$$`;
  return (
    <div className="my-2 overflow-hidden rounded-2xl border border-accent/35 bg-white shadow-xs">
      <div className="flex items-center gap-2 border-b border-line bg-accent-soft/60 px-4 py-2.5 text-xs font-bold text-navy">
        <Sigma className="h-4 w-4 text-accent" />
        {data.title}
      </div>
      <div className="space-y-3 p-4 text-sm">
        <div className="rounded-xl border border-line bg-canvas/80 px-4 py-3 text-center text-ink">
          <RichMarkdown content={latexBlock} />
        </div>
        {data.variables && data.variables.length > 0 && (
          <ul className="space-y-1 text-xs text-muted">
            {data.variables.map((v, i) => (
              <li key={i}>• {v}</li>
            ))}
          </ul>
        )}
        <p className="text-xs leading-relaxed text-ink">
          <strong>When to use:</strong> {data.whenToUse}
        </p>
        {data.commonMistake && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{data.commonMistake}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function InteractiveSourcesRow({ data }: { data: GenerativeSourcesPayload }) {
  if (!data.sources || data.sources.length === 0) return null;
  return (
    <div className="my-2 space-y-1.5">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
        Sources from your memories
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {data.sources.map((src) => {
          const Icon = TYPE_META[src.type]?.icon ?? TYPE_META.note.icon;
          return (
            <Link
              key={src.id}
              href={`/?capture=${encodeURIComponent(src.id)}`}
              className="group flex items-start justify-between gap-2.5 rounded-xl border border-line bg-white p-3 transition hover:border-accent"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-navy group-hover:text-accent">
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{src.title}</span>
                </div>
                {src.snippet && <p className="mt-1 line-clamp-2 text-xs text-muted">{src.snippet}</p>}
              </div>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted group-hover:text-accent" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

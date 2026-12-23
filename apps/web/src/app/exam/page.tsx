'use client';

import { useMemo, useState } from 'react';
import type { ExamPrepKit } from '@recallify/shared';
import { RichMarkdown } from '@/components/RichMarkdown';
import { useWorkspace } from '@/context/WorkspaceContext';
import { createCaptureWithAI } from '@/lib/recallify-client';
import { loadClientAISettings } from '@/lib/settings';
import {
  Brain,
  Check,
  ChevronDown,
  FileText,
  GraduationCap,
  Loader2,
  Printer,
  Sparkles,
} from 'lucide-react';

export default function ExamModePage() {
  const { captures, notebooks, accessToken, refresh, createFlashcards, openCapture } = useWorkspace();

  const [selectedNotebookId, setSelectedNotebookId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [kit, setKit] = useState<ExamPrepKit | null>(null);
  const [openAnswers, setOpenAnswers] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [savedNoteMsg, setSavedNoteMsg] = useState<string | null>(null);
  const [savingCards, setSavingCards] = useState(false);

  const selectedNotebook = notebooks.find((n) => n.id === selectedNotebookId) ?? null;

  const targetCaptures = useMemo(() => {
    if (!selectedNotebookId) return captures;
    return captures.filter((c) => c.notebook_id === selectedNotebookId);
  }, [captures, selectedNotebookId]);

  async function handleGenerate() {
    if (targetCaptures.length === 0) {
      setError('Pick a notebook that has at least one saved memory.');
      return;
    }

    setLoading(true);
    setError(null);
    setSavedNoteMsg(null);
    setOpenAnswers({});

    try {
      const res = await fetch('/api/exam', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          notebookId: selectedNotebookId || null,
          notebookName: selectedNotebook?.name ?? 'All Memories',
          localCaptures: targetCaptures.slice(0, 20).map((c) => ({
            title: c.title,
            summary: c.summary,
            visual_explanation: c.visual_explanation,
            extracted_text: c.extracted_text,
            raw_content: c.raw_content,
            key_concepts: c.key_concepts,
          })),
          ai_settings: loadClientAISettings(),
        }),
      });
      const data = (await res.json()) as { examKit?: ExamPrepKit; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to generate Exam Prep Kit.');
      setKit(data.examKit ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build Exam Prep Kit.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveKitAsMemory() {
    if (!kit) return;
    setSavedNoteMsg(null);
    const md = [
      `## Revision Summary\n${kit.summary_markdown}`,
      `## Formula & Rule Sheet\n${kit.formula_sheet_markdown}`,
      `## Likely Exam Questions\n${kit.likely_questions
        .map((q, i) => `**Q${i + 1} (${q.topic}):** ${q.question}\n\n*Answer:* ${q.answer}`)
        .join('\n\n')}`,
    ].join('\n\n---\n\n');

    const created = await createCaptureWithAI(
      {
        type: 'note',
        title: `Exam Prep Kit — ${kit.notebook_name}`,
        raw_content: md,
        notebook_id: selectedNotebookId || null,
      },
      accessToken
    );
    await refresh();
    setSavedNoteMsg('Saved to notebook!');
    openCapture(created.id);
  }

  async function handleTurnQuestionsIntoFlashcards() {
    if (!kit || targetCaptures.length === 0) return;
    setSavingCards(true);
    try {
      await createFlashcards(targetCaptures[0]!, Math.min(6, Math.max(3, kit.likely_questions.length)));
      setSavedNoteMsg('Flashcards added to Revise Today!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create flashcards.');
    } finally {
      setSavingCards(false);
    }
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Controls Header */}
        <section className="rounded-3xl border border-line bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy text-white">
                <GraduationCap className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-ink">Exam Mode</h1>
                <p className="text-sm text-muted">
                  Pick a notebook to synthesize a revision summary, LaTeX formula sheet, and likely exam questions.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <select
              value={selectedNotebookId}
              onChange={(e) => setSelectedNotebookId(e.target.value)}
              aria-label="Choose notebook for exam prep"
              className="min-w-[220px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-ink focus:border-accent focus:outline-none sm:max-w-xs"
            >
              <option value="">All Memories ({captures.length})</option>
              {notebooks.map((nb) => {
                const count = captures.filter((c) => c.notebook_id === nb.id).length;
                return (
                  <option key={nb.id} value={nb.id}>
                    {nb.name} ({count})
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading || targetCaptures.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-hi disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {loading ? 'Synthesizing Exam Kit…' : 'Generate Exam Prep Kit'}
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}
        </section>

        {/* Generated Kit */}
        {kit && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-white px-5 py-3 shadow-2xs">
              <span className="text-sm font-bold text-navy">
                Study Kit Ready · {kit.notebook_name}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {savedNoteMsg && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <Check className="h-3.5 w-3.5" />
                    {savedNoteMsg}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleTurnQuestionsIntoFlashcards}
                  disabled={savingCards}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent"
                >
                  <Brain className="h-3.5 w-3.5 text-accent" />
                  Save to Flashcards
                </button>
                <button
                  type="button"
                  onClick={handleSaveKitAsMemory}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent"
                >
                  <FileText className="h-3.5 w-3.5 text-accent" />
                  Save Kit as Note
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-hi"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print / PDF
                </button>
              </div>
            </div>

            {/* Revision Summary */}
            <section className="rounded-3xl border border-line bg-white p-6 shadow-xs">
              <h2 className="mb-3 text-base font-bold text-navy">1. High-Yield Revision Summary</h2>
              <div className="text-sm leading-relaxed text-ink">
                <RichMarkdown content={kit.summary_markdown} />
              </div>
            </section>

            {/* Formula Sheet */}
            <section className="rounded-3xl border border-line bg-white p-6 shadow-xs">
              <h2 className="mb-3 text-base font-bold text-navy">2. Formula &amp; Rule Cheat Sheet</h2>
              <div className="rounded-2xl border border-line bg-canvas/70 p-4 text-sm text-ink">
                <RichMarkdown content={kit.formula_sheet_markdown} />
              </div>
            </section>

            {/* Likely Exam Questions */}
            <section className="rounded-3xl border border-line bg-white p-6 shadow-xs">
              <h2 className="mb-4 text-base font-bold text-navy">
                3. Likely Exam Questions ({kit.likely_questions.length})
              </h2>
              <div className="space-y-3">
                {kit.likely_questions.map((q, idx) => {
                  const open = Boolean(openAnswers[idx]);
                  return (
                    <div key={idx} className="overflow-hidden rounded-2xl border border-line bg-canvas/40">
                      <button
                        type="button"
                        onClick={() => setOpenAnswers((prev) => ({ ...prev, [idx]: !open }))}
                        className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left"
                      >
                        <div className="space-y-1">
                          <span className="inline-block rounded-full bg-chip px-2.5 py-0.5 text-[11px] font-semibold text-navy">
                            {q.topic}
                          </span>
                          <div className="text-sm font-semibold text-ink">
                            <RichMarkdown content={`Q${idx + 1}. ${q.question}`} />
                          </div>
                        </div>
                        <ChevronDown
                          className={`mt-1 h-4 w-4 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
                        />
                      </button>
                      {open && (
                        <div className="border-t border-line bg-white px-4 py-3 text-sm text-ink">
                          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                            Model Answer
                          </div>
                          <RichMarkdown content={q.answer} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

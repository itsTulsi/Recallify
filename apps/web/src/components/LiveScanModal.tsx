'use client';

import { useEffect, useRef } from 'react';
import { experimental_useObject as useObject } from '@ai-sdk/react';
import { AIAnalysisResultSchema, type AIAnalysisResult } from '@recallify/shared';
import { motion } from 'motion/react';
import { RichMarkdown } from '@/components/RichMarkdown';
import type { CreateCapturePayload } from '@/lib/recallify-client';
import { loadClientAISettings } from '@/lib/settings';
import { Loader2, ScanLine, Sparkles, Tag, X } from 'lucide-react';

interface LiveScanModalProps {
  pending: CreateCapturePayload | null;
  existingNotebooks: string[];
  onCancel: () => void;
  onComplete: (payload: CreateCapturePayload, analysis: AIAnalysisResult) => Promise<void>;
  onFallbackAnalyze: (payload: CreateCapturePayload) => Promise<void>;
}

const KIND_STYLES: Record<string, string> = {
  formula: 'border-blue-400 bg-blue-500/20 text-blue-100',
  error: 'border-rose-400 bg-rose-500/25 text-rose-100',
  diagram: 'border-emerald-400 bg-emerald-500/20 text-emerald-100',
  text: 'border-amber-300 bg-amber-400/20 text-amber-100',
};

export function LiveScanModal({
  pending,
  existingNotebooks,
  onCancel,
  onComplete,
  onFallbackAnalyze,
}: LiveScanModalProps) {
  const startedForRef = useRef<string | null>(null);
  const completedRef = useRef(false);

  const { object, submit, isLoading, stop } = useObject({
    api: '/api/captures/scan-stream',
    schema: AIAnalysisResultSchema,
    onFinish: async ({ object: finalObj, error }) => {
      if (!pending || completedRef.current) return;
      completedRef.current = true;
      if (error || !finalObj?.title || !finalObj?.summary) {
        await onFallbackAnalyze(pending);
        return;
      }
      await onComplete(pending, finalObj);
    },
    onError: async () => {
      if (!pending || completedRef.current) return;
      completedRef.current = true;
      await onFallbackAnalyze(pending);
    },
  });

  useEffect(() => {
    if (!pending?.image_base64) {
      startedForRef.current = null;
      completedRef.current = false;
      return;
    }

    const sig = `${pending.title ?? ''}|${pending.image_base64.slice(0, 64)}`;
    if (startedForRef.current === sig) return;
    startedForRef.current = sig;
    completedRef.current = false;

    const aiSettings = loadClientAISettings();
    if (typeof navigator !== 'undefined' && (!navigator.onLine || aiSettings.preferOffline)) {
      completedRef.current = true;
      void onFallbackAnalyze(pending);
      return;
    }

    submit({
      imageBase64: pending.image_base64,
      imageMimeType: pending.image_mime_type || 'image/png',
      titleHint: pending.title,
      textContent: pending.raw_content,
      sourceUrl: pending.source_url,
      existingNotebooks,
      aiSettings,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  if (!pending?.image_base64) return null;

  const regions = (object?.visual_regions ?? []).filter(
    (r): r is NonNullable<typeof r> & { box_2d: [number, number, number, number] } =>
      Boolean(r && Array.isArray(r.box_2d) && r.box_2d.length === 4)
  );
  const concepts = (object?.key_concepts ?? []).filter((c): c is string => Boolean(c));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/80 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-4xl overflow-hidden rounded-3xl border border-white/15 bg-white text-ink shadow-2xl"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-white/15 bg-navy px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <ScanLine className="h-5 w-5 animate-pulse text-sky-300" />
            <div>
              <h2 className="text-sm font-bold tracking-tight">Live Screenshot Scan</h2>
              <p className="text-[11px] text-slate-300">
                Detecting formulas, diagrams &amp; text regions in real time…
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stop();
              onCancel();
            }}
            aria-label="Cancel live scan"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-12">
          {/* Left: Image + Motion Scan Beam + Detected Regions */}
          <div className="md:col-span-6">
            <div className="relative overflow-hidden rounded-2xl border border-line bg-slate-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pending.image_base64}
                alt="Scanning screenshot"
                className="max-h-[380px] w-full object-contain"
              />

              {/* Animated Motion laser scan beam */}
              {isLoading && (
                <motion.div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-sky-400 to-transparent shadow-[0_0_18px_4px_rgba(56,189,248,0.8)]"
                  initial={{ top: '2%' }}
                  animate={{ top: ['2%', '96%', '2%'] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}

              {/* Bounding Box Highlights popping in */}
              {regions.map((r, i) => {
                const [ymin, xmin, ymax, xmax] = r.box_2d;
                const top = `${Math.max(0, Math.min(100, (ymin ?? 0) / 10))}%`;
                const left = `${Math.max(0, Math.min(100, (xmin ?? 0) / 10))}%`;
                const height = `${Math.max(2, Math.min(100, ((ymax ?? 0) - (ymin ?? 0)) / 10))}%`;
                const width = `${Math.max(2, Math.min(100, ((xmax ?? 0) - (xmin ?? 0)) / 10))}%`;
                const cls = KIND_STYLES[r.kind ?? 'text'] ?? KIND_STYLES.text;

                return (
                  <motion.div
                    key={`${r.label}-${i}`}
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    style={{ top, left, width, height }}
                    className={`pointer-events-none absolute rounded-md border-2 ${cls}`}
                  >
                    {r.label && (
                      <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                        {r.label}
                      </span>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </div>

          {/* Right: Streaming Title, Tags, Summary */}
          <div className="flex flex-col justify-between space-y-4 md:col-span-6">
            <div className="space-y-4">
              <div>
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-accent">
                  <Sparkles className="h-3.5 w-3.5" />
                  Title
                </div>
                <div className="min-h-[28px] text-lg font-bold text-ink">
                  {object?.title || (
                    <span className="inline-flex items-center gap-2 text-sm font-medium text-muted">
                      <Loader2 className="h-4 w-4 animate-spin text-accent" />
                      Reading image contents…
                    </span>
                  )}
                </div>
              </div>

              {concepts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {concepts.map((tag, idx) => (
                    <motion.span
                      key={`${tag}-${idx}`}
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="inline-flex items-center gap-1 rounded-full bg-chip px-2.5 py-1 text-xs font-medium text-navy"
                    >
                      <Tag className="h-3 w-3 text-accent" />
                      {tag}
                    </motion.span>
                  ))}
                </div>
              )}

              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  AI Study Summary
                </div>
                <div className="max-h-48 overflow-y-auto rounded-2xl border border-line bg-canvas/70 p-3.5 text-xs leading-relaxed text-ink">
                  {object?.summary ? (
                    <RichMarkdown content={object.summary} />
                  ) : (
                    <span className="text-muted">Streaming structured summary &amp; formulas…</span>
                  )}
                </div>
              </div>

              {regions.length > 0 && (
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  ✓ Highlighted {regions.length} clickable region{regions.length === 1 ? '' : 's'} inside image
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
              <span>Notebook: {object?.suggested_notebook || 'Auto-detecting…'}</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-navy">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                Finalizing memory…
              </span>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

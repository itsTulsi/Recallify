'use client';

import { useState } from 'react';
import type { Notebook } from '@recallify/shared';
import type { LocalCapture } from '@/lib/local-db';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

interface CaptureDetailModalProps {
  capture: LocalCapture | null;
  notebooks: Notebook[];
  onClose: () => void;
  onSave: (id: string, updates: Partial<LocalCapture>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onReanalyzeImage: (capture: LocalCapture) => Promise<void>;
}

export function CaptureDetailModal({
  capture,
  notebooks,
  onClose,
  onSave,
  onDelete,
  onReanalyzeImage,
}: CaptureDetailModalProps) {
  const [title, setTitle] = useState(capture?.title ?? '');
  const [notebookId, setNotebookId] = useState(capture?.notebook_id ?? '');
  const [summary, setSummary] = useState(capture?.summary ?? '');
  const [rawContent, setRawContent] = useState(capture?.raw_content ?? '');
  const [saving, setSaving] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [copiedOcr, setCopiedOcr] = useState(false);

  if (!capture) return null;

  const imageSrc = capture.screenshot_url || capture.image_data_url;

  async function handleSave() {
    if (!capture) return;
    setSaving(true);
    try {
      await onSave(capture.id, {
        title: title.trim() || capture.title,
        notebook_id: notebookId || null,
        summary: summary.trim() || null,
        raw_content: rawContent || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleReanalyze() {
    if (!capture) return;
    setReanalyzing(true);
    try {
      await onReanalyzeImage(capture);
    } finally {
      setReanalyzing(false);
    }
  }

  function handleCopyOcr() {
    if (!capture?.extracted_text) return;
    navigator.clipboard.writeText(capture.extracted_text);
    setCopiedOcr(true);
    setTimeout(() => setCopiedOcr(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/65 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-[#252d44] bg-[#101421] shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-[#20273c] px-6 py-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 font-medium uppercase text-indigo-300">
              {capture.type}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {new Date(capture.captured_at).toLocaleString()}
            </span>
            <span className="rounded bg-white/5 px-2 py-0.5 text-[11px]">
              AI: {capture.ai_provider}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onDelete(capture.id)}
              className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-400"
              title="Delete capture"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Title & Notebook */}
          <div className="space-y-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-transparent bg-transparent text-xl font-semibold text-white focus:border-[#2d3654] focus:bg-[#161b2d] focus:px-3 focus:py-1.5 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={notebookId}
                onChange={(e) => setNotebookId(e.target.value)}
                className="rounded-lg border border-[#252d44] bg-[#161b2d] px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Uncategorized</option>
                {notebooks.map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.name}
                  </option>
                ))}
              </select>

              {capture.source_url && (
                <a
                  href={capture.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs text-indigo-300 hover:bg-indigo-500/15"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {capture.source_domain || capture.source_url}
                </a>
              )}
            </div>
          </div>

          {/* Screenshot preview */}
          {imageSrc && (
            <div className="overflow-hidden rounded-xl border border-[#252d44] bg-[#0b0d14]">
              <img src={imageSrc} alt={capture.title} className="max-h-80 w-full object-contain" />
            </div>
          )}

          {/* Upgrade visual analysis banner if degraded OCR-only */}
          {imageSrc && capture.needs_visual_analysis && (
            <div className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              <span>
                This screenshot was saved offline with text-only OCR. Run multimodal Vision AI to study and explain the image contents.
              </span>
              <button
                onClick={handleReanalyze}
                disabled={reanalyzing}
                className="ml-3 flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 font-medium text-slate-950 hover:bg-amber-400"
              >
                {reanalyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Explain Image
              </button>
            </div>
          )}

          {/* AI Visual Explanation */}
          {capture.visual_explanation && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/25 p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  <Eye className="h-4 w-4" /> AI Visual Study & Explanation
                </span>
                {imageSrc && (
                  <button
                    onClick={handleReanalyze}
                    disabled={reanalyzing}
                    className="flex items-center gap-1 text-[11px] text-indigo-300 hover:text-white"
                  >
                    <RefreshCw className={`h-3 w-3 ${reanalyzing ? 'animate-spin' : ''}`} />
                    Re-analyze
                  </button>
                )}
              </div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                {capture.visual_explanation}
              </p>
            </div>
          )}

          {/* AI Summary */}
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" /> AI Summary
            </label>
            <textarea
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full rounded-xl border border-[#232b42] bg-[#141929] p-3 text-sm leading-relaxed text-slate-200 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Key Concepts */}
          {capture.key_concepts.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Key Concepts
              </div>
              <div className="flex flex-wrap gap-2">
                {capture.key_concepts.map((concept) => (
                  <span
                    key={concept}
                    className="rounded-lg border border-[#28314d] bg-[#171d30] px-2.5 py-1 text-xs text-indigo-200"
                  >
                    #{concept}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Extracted OCR Text */}
          {capture.extracted_text && (
            <div className="rounded-xl border border-[#232b42] bg-[#141929] p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <FileText className="h-3.5 w-3.5" /> Extracted Text (OCR / Clean Text)
                </span>
                <button
                  onClick={handleCopyOcr}
                  className="flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                >
                  {copiedOcr ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedOcr ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-300">
                {capture.extracted_text}
              </pre>
            </div>
          )}

          {/* Original Content */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Original Content / Personal Notes
            </label>
            <textarea
              rows={6}
              value={rawContent}
              onChange={(e) => setRawContent(e.target.value)}
              placeholder="Add or edit original notes..."
              className="w-full rounded-xl border border-[#232b42] bg-[#141929] p-3 text-sm leading-relaxed text-slate-200 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-[#20273c] px-6 py-4">
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-slate-400 hover:text-white">
            Close
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}

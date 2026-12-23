'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Notebook } from '@recallify/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { LocalCapture } from '@/lib/local-db';
import { captureImage, capturePdfSrc } from '@/lib/capture-ui';
import { splitTroubleshooting } from '@/lib/markdown-sections';
import { DetailWave } from './DetailWave';
import { RichMarkdown } from './RichMarkdown';
import { ViewTransitionWrap } from './ViewTransitionWrap';
import {
  ArrowLeft,
  BookOpen,
  Brain,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Folder,
  Info,
  Link2,
  Loader2,
  Maximize2,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ScanLine,
  Share2,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';

interface MemoryDetailProps {
  capture: LocalCapture | null;
  notebooks: Notebook[];
  notebookColors: Record<string, string>;
  onSave: (id: string, updates: Partial<LocalCapture>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onReanalyze: (capture: LocalCapture) => Promise<void>;
  onNew: () => void;
  onBack?: () => void;
}

export function MemoryDetail(props: MemoryDetailProps) {
  const { capture, onNew } = props;

  if (!capture) {
    return (
      <div className="relative flex h-full flex-1 items-center justify-center overflow-hidden rounded-3xl border border-line bg-white p-8 text-center shadow-sm">
        <DetailWave />
        <div className="relative z-10 max-w-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-navy text-white">
            <BookOpen className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-bold text-ink">Select a memory</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Capture screenshots, highlights, webpages or quick notes. Recallify studies images, renders
            formulas, diagnoses errors and organizes everything for you.
          </p>
          <button
            type="button"
            onClick={onNew}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-hi"
          >
            <ScanLine className="h-4 w-4" />
            Capture Memory
          </button>
        </div>
      </div>
    );
  }

  return <DetailBody {...props} capture={capture} />;
}

function providerLabel(provider: unknown): string {
  const p = String(provider ?? '').trim();
  const v = p.toLowerCase();
  if (!v) return 'Analysis';
  if (/ollama|local/.test(v)) return 'Analysis (Local)';
  if (/gemini|cloud|openai|anthropic|claude/.test(v)) return 'Analysis (Cloud)';
  return `Analysis (${p})`;
}

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function DetailBody({
  capture,
  notebooks,
  notebookColors,
  onSave,
  onDelete,
  onReanalyze,
  onBack,
}: MemoryDetailProps & { capture: LocalCapture }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(capture.title);
  const [notebookId, setNotebookId] = useState(capture.notebook_id ?? '');
  const [summary, setSummary] = useState(capture.summary ?? '');
  const [rawContent, setRawContent] = useState(capture.raw_content ?? '');
  const [concepts, setConcepts] = useState<string[]>(capture.key_concepts);
  const [addingTag, setAddingTag] = useState(false);
  const [tagInput, setTagInput] = useState('');

  const { flashcards, createFlashcards } = useWorkspace();
  const [saving, setSaving] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [creatingCards, setCreatingCards] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [troubleOpen, setTroubleOpen] = useState(false);
  const [copiedOcr, setCopiedOcr] = useState(false);
  const [lightbox, setLightbox] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showHotspots, setShowHotspots] = useState(true);
  const [activeRegionIdx, setActiveRegionIdx] = useState<number | null>(null);

  const regions = capture.visual_regions ?? [];
  const activeRegion = activeRegionIdx !== null ? regions[activeRegionIdx] ?? null : null;

  const imageSrc = captureImage(capture);
  const pdfSrc = capturePdfSrc(capture);
  const hasMedia = Boolean(imageSrc || pdfSrc);

  const dirty =
    title !== capture.title ||
    notebookId !== (capture.notebook_id ?? '') ||
    summary !== (capture.summary ?? '') ||
    rawContent !== (capture.raw_content ?? '') ||
    !sameList(concepts, capture.key_concepts);

  const parts = useMemo(() => {
    const vis = splitTroubleshooting(capture.visual_explanation);
    const sum = splitTroubleshooting(summary);
    return {
      visual: vis.main,
      trouble: vis.trouble ?? sum.trouble,
      summary: vis.trouble ? summary : sum.main,
    };
  }, [capture.visual_explanation, summary]);

  const selectedNotebookIndex = notebooks.findIndex((n) => n.id === notebookId);
  const folderColor = notebookId ? notebookColors[notebookId] : undefined;

  function flash(message: string) {
    setToast(message);
    setTimeout(() => setToast(null), 1800);
  }

  function resetFields() {
    setTitle(capture.title);
    setNotebookId(capture.notebook_id ?? '');
    setSummary(capture.summary ?? '');
    setRawContent(capture.raw_content ?? '');
    setConcepts(capture.key_concepts);
    setAddingTag(false);
    setTagInput('');
    setEditing(false);
  }

  async function handleSave() {
    setSaving(true);
    try {
      await onSave(capture.id, {
        title: title.trim() || capture.title,
        notebook_id: notebookId || null,
        summary: summary.trim() || null,
        raw_content: rawContent || null,
        key_concepts: concepts,
      });
      setEditing(false);
      flash('Saved');
    } finally {
      setSaving(false);
    }
  }

  async function handleReanalyze() {
    setReanalyzing(true);
    try {
      await onReanalyze(capture);
    } finally {
      setReanalyzing(false);
    }
  }

  const captureCardsCount = useMemo(
    () => flashcards.filter((f) => f.capture_id === capture.id).length,
    [flashcards, capture.id]
  );

  async function handleCreateFlashcards() {
    setCreatingCards(true);
    try {
      const created = await createFlashcards(capture, 4);
      flash(`Created ${created.length} flashcards`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Could not create flashcards');
    } finally {
      setCreatingCards(false);
    }
  }

  function buildMarkdown() {
    return [
      `# ${title}`,
      capture.source_url ? `Source: ${capture.source_url}` : '',
      `Captured: ${capture.captured_at}`,
      concepts.length ? `Concepts: ${concepts.join(', ')}` : '',
      '',
      summary ? `## Summary\n${summary}\n` : '',
      capture.visual_explanation ? `## Visual Explanation\n${capture.visual_explanation}\n` : '',
      capture.extracted_text ? `## Extracted Text (OCR)\n${capture.extracted_text}\n` : '',
      rawContent ? `## Notes\n${rawContent}\n` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  function handleExport() {
    const blob = new Blob([buildMarkdown()], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.slice(0, 40).replace(/[^a-z0-9]+/gi, '-') || 'memory'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleShare() {
    const text = buildMarkdown();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      flash('Copied to clipboard');
    } catch {
      flash('Could not copy');
    }
  }

  async function handleCopyLink() {
    setMoreOpen(false);
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?capture=${encodeURIComponent(capture.id)}`);
      flash('Link copied');
    } catch {
      flash('Could not copy');
    }
  }

  async function handleDelete() {
    setMoreOpen(false);
    if (window.confirm('Delete this memory? This cannot be undone.')) {
      await onDelete(capture.id);
    }
  }

  function addTag(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = tagInput.trim();
    if (cleaned && !concepts.includes(cleaned)) setConcepts([...concepts, cleaned]);
    setTagInput('');
    setAddingTag(false);
  }

  const captured = new Date(capture.captured_at);
  const capturedDate = captured.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const capturedTime = captured.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const iconBtn = 'rounded-lg p-2 text-ink transition hover:bg-slate-100';
  const card = 'overflow-hidden rounded-2xl border border-line bg-white';

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden border-line bg-white shadow-sm md:rounded-3xl md:border">
      <DetailWave />

      {/* Toolbar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4 md:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              title="Back to list"
              className="rounded-lg border border-slate-300 bg-white p-2 text-ink md:hidden"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}

          <label className="relative inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white py-2 pl-3 pr-9 text-[15px] font-medium text-ink shadow-xs">
            <Folder
              className="h-5 w-5 shrink-0"
              style={{ color: folderColor ?? '#2F6FEB', fill: folderColor ?? '#2F6FEB' }}
              strokeWidth={1.5}
            />
            <select
              value={notebookId}
              onChange={(e) => setNotebookId(e.target.value)}
              aria-label="Notebook"
              className="max-w-[170px] cursor-pointer appearance-none truncate bg-transparent pr-2 focus:outline-none"
            >
              <option value="">No notebook</option>
              {notebooks.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4" />
            <span className="sr-only">{selectedNotebookIndex >= 0 ? notebooks[selectedNotebookIndex]!.name : ''}</span>
          </label>

          {imageSrc && (
            <button
              type="button"
              onClick={handleReanalyze}
              disabled={reanalyzing}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-[15px] font-medium text-ink shadow-xs transition hover:border-accent disabled:opacity-60"
            >
              {reanalyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {reanalyzing ? 'Studying…' : 'Re-study Image'}
            </button>
          )}

          {captureCardsCount > 0 ? (
            <Link
              href={`/revise?capture=${encodeURIComponent(capture.id)}`}
              className="inline-flex items-center gap-2 rounded-xl border border-accent/40 bg-accent-soft px-3.5 py-2 text-[15px] font-semibold text-navy shadow-xs transition hover:border-accent"
            >
              <Brain className="h-4 w-4 text-accent" />
              Revise Cards ({captureCardsCount})
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleCreateFlashcards}
              disabled={creatingCards}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-[15px] font-medium text-ink shadow-xs transition hover:border-accent disabled:opacity-60"
            >
              {creatingCards ? <Loader2 className="h-4 w-4 animate-spin" /> : <Brain className="h-4 w-4 text-accent" />}
              {creatingCards ? 'Creating Cards…' : 'Create Flashcards'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button type="button" onClick={handleShare} title="Share" className={iconBtn}>
            <Share2 className="h-5 w-5" strokeWidth={1.7} />
          </button>
          <button type="button" onClick={handleExport} title="Download as Markdown" className={iconBtn}>
            <Download className="h-5 w-5" strokeWidth={1.7} />
          </button>
          <button type="button" onClick={handleDelete} title="Delete memory" className={`${iconBtn} hover:text-rose-600`}>
            <Trash2 className="h-5 w-5" strokeWidth={1.7} />
          </button>

          {(editing || dirty) && (
            <button
              type="button"
              onClick={resetFields}
              className="ml-1 rounded-xl px-3.5 py-2 text-[15px] font-medium text-muted transition hover:bg-slate-100 hover:text-ink"
            >
              Cancel
            </button>
          )}
          {editing || dirty ? (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2 text-[15px] font-semibold text-white transition hover:bg-navy-hi disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="ml-1 inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-4 py-2 text-[15px] font-medium text-ink transition hover:bg-slate-200"
            >
              <Pencil className="h-4 w-4" />
              Edit
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="relative z-10 min-h-0 flex-1 overflow-y-auto px-5 pb-6 md:px-6">
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="inline-flex items-center gap-2 text-ink">
            <Sparkles className="h-[18px] w-[18px]" strokeWidth={1.7} />
            {providerLabel(capture.ai_provider)}
            <span title={`AI provider: ${String(capture.ai_provider ?? 'unknown')}`} className="text-muted">
              <Info className="h-4 w-4" />
            </span>
          </span>
          <span className="text-muted">
            Captured on {capturedDate} · {capturedTime}
          </span>
        </div>

        <div className="mt-5 flex items-center gap-3">
          <span className="h-8 w-1 shrink-0 rounded-full bg-accent" />
          {editing ? (
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Title"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[26px] font-bold tracking-tight text-ink focus:border-accent focus:outline-none"
            />
          ) : (
            <h2 className="text-[28px] font-bold leading-tight tracking-tight text-ink">{title}</h2>
          )}
        </div>

        {capture.source_url && (
          <a
            href={capture.source_url}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-accent hover:underline"
          >
            <ExternalLink className="h-4 w-4 shrink-0" />
            <span className="truncate">{capture.source_url}</span>
          </a>
        )}

        {imageSrc && capture.needs_visual_analysis && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span>Queued offline with OCR text only. Run vision AI to study and explain this image.</span>
            <button
              type="button"
              onClick={handleReanalyze}
              disabled={reanalyzing}
              className="rounded-xl bg-navy px-3.5 py-1.5 font-semibold text-white hover:bg-navy-hi disabled:opacity-60"
            >
              {reanalyzing ? 'Analyzing…' : 'Explain Image'}
            </button>
          </div>
        )}

        <div
          className={
            hasMedia
              ? 'mt-6 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]'
              : 'mt-6 max-w-4xl space-y-5'
          }
        >
          {hasMedia && (
            <div className="min-w-0 space-y-3">
              {imageSrc && (
                <ViewTransitionWrap name={`capture-${capture.id}`}>
                  <div className="space-y-2">
                    <div className="relative rounded-2xl border border-line bg-white p-2 shadow-xs">
                      <div className="relative overflow-hidden rounded-xl bg-slate-50">
                        <img
                          src={imageSrc}
                          alt={title}
                          className="max-h-[440px] w-full object-contain"
                        />

                        {/* Interactive SVG bounding-box layer for clickable formulas, errors & diagrams */}
                        {showHotspots && regions.length > 0 && (
                          <>
                            <svg
                              viewBox="0 0 1000 1000"
                              preserveAspectRatio="none"
                              className="absolute inset-0 h-full w-full"
                            >
                              {regions.map((r, idx) => {
                                const [ymin, xmin, ymax, xmax] = r.box_2d;
                                const w = Math.max(24, xmax - xmin);
                                const h = Math.max(24, ymax - ymin);
                                const selected = activeRegionIdx === idx;
                                const stroke =
                                  r.kind === 'error'
                                    ? '#e11d48'
                                    : r.kind === 'formula'
                                      ? '#2563eb'
                                      : r.kind === 'diagram'
                                        ? '#059669'
                                        : '#d97706';
                                const fill = selected
                                  ? `${stroke}33`
                                  : `${stroke}18`;

                                return (
                                  <g
                                    key={`${r.label}-${idx}`}
                                    className="cursor-pointer"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setActiveRegionIdx(selected ? null : idx);
                                    }}
                                  >
                                    <rect
                                      x={xmin}
                                      y={ymin}
                                      width={w}
                                      height={h}
                                      rx={14}
                                      fill={fill}
                                      stroke={stroke}
                                      strokeWidth={selected ? 7 : 4}
                                    />
                                    <circle cx={xmin + 18} cy={ymin + 18} r={16} fill={stroke} />
                                    <text
                                      x={xmin + 18}
                                      y={ymin + 24}
                                      textAnchor="middle"
                                      fontSize={18}
                                      fontWeight="bold"
                                      fill="#ffffff"
                                    >
                                      {idx + 1}
                                    </text>
                                  </g>
                                );
                              })}
                            </svg>

                            {/* CSS Anchor Positioning targets */}
                            {regions.map((r, idx) => {
                              const [ymin, xmin, ymax, xmax] = r.box_2d;
                              return (
                                <button
                                  key={`anchor-${idx}`}
                                  type="button"
                                  aria-label={`Inspect ${r.label}`}
                                  onClick={() => setActiveRegionIdx(activeRegionIdx === idx ? null : idx)}
                                  style={
                                    {
                                      top: `${ymin / 10}%`,
                                      left: `${xmin / 10}%`,
                                      height: `${Math.max(3, (ymax - ymin) / 10)}%`,
                                      width: `${Math.max(3, (xmax - xmin) / 10)}%`,
                                      anchorName: `--rf-region-${idx}`,
                                    } as React.CSSProperties
                                  }
                                  className="pointer-events-none absolute bg-transparent"
                                />
                              );
                            })}
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setLightbox(true)}
                        title="View full size"
                        className="absolute right-4 top-4 rounded-lg border border-white/70 bg-slate-900/55 p-1.5 text-white backdrop-blur-sm transition hover:bg-slate-900/75"
                      >
                        <Maximize2 className="h-4 w-4" />
                      </button>

                      {/* Floating / CSS-anchored region explanation beside the tapped region */}
                      {activeRegion && activeRegionIdx !== null && (
                        <div
                          style={
                            {
                              positionAnchor: `--rf-region-${activeRegionIdx}`,
                            } as React.CSSProperties
                          }
                          className="rf-anchor-popover z-30 mt-2 w-full max-w-xs rounded-2xl border border-accent/40 bg-white p-3.5 text-xs shadow-xl"
                        >
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-bold text-navy">
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-white">
                                {activeRegionIdx + 1}
                              </span>
                              {activeRegion.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveRegionIdx(null)}
                              aria-label="Close region explanation"
                              className="rounded p-0.5 text-muted hover:text-ink"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="text-xs leading-relaxed text-ink">
                            <RichMarkdown content={activeRegion.explanation} />
                          </div>
                        </div>
                      )}
                    </div>

                    {regions.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                        <span className="text-muted">
                          Tap any highlighted formula, error, or diagram box ({regions.length}) to inspect it
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowHotspots((v) => !v);
                            if (showHotspots) setActiveRegionIdx(null);
                          }}
                          className="font-semibold text-accent hover:underline"
                        >
                          {showHotspots ? 'Hide boxes' : 'Show boxes'}
                        </button>
                      </div>
                    )}
                  </div>
                </ViewTransitionWrap>
              )}

              {pdfSrc && (
                <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-xs">
                  <div className="flex items-center justify-between border-b border-line bg-canvas px-4 py-2.5 text-xs font-semibold text-navy">
                    <span>PDF Lecture Slides / Document</span>
                    <a
                      href={pdfSrc}
                      download={`${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'slides'}.pdf`}
                      className="text-accent hover:underline"
                    >
                      Download PDF
                    </a>
                  </div>
                  <object
                    data={pdfSrc}
                    type="application/pdf"
                    className="h-[420px] w-full bg-slate-50"
                  >
                    <div className="p-6 text-center text-sm text-muted">
                      PDF preview unavailable inline.{' '}
                      <a
                        href={pdfSrc}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-accent hover:underline"
                      >
                        Open PDF
                      </a>
                    </div>
                  </object>
                </div>
              )}

              {capture.extracted_text && (
                <>
                  <div className="flex items-stretch gap-3">
                    <button
                      type="button"
                      onClick={() => setOcrOpen((v) => !v)}
                      aria-expanded={ocrOpen}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-[15px] text-ink transition hover:border-accent"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <FileText className="h-5 w-5 shrink-0" strokeWidth={1.7} />
                        <span className="truncate">Extracted OCR Text · {ocrOpen ? 'Hide' : 'Show'}</span>
                      </span>
                      <ChevronDown className={`h-4 w-4 shrink-0 transition ${ocrOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(capture.extracted_text || '');
                        setCopiedOcr(true);
                        setTimeout(() => setCopiedOcr(false), 1600);
                      }}
                      className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-4 text-[15px] font-medium text-ink transition hover:bg-slate-200"
                    >
                      {copiedOcr ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                      {copiedOcr ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  {ocrOpen && (
                    <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-canvas px-4 py-3 font-mono text-xs leading-relaxed text-ink">
                      {capture.extracted_text}
                    </pre>
                  )}
                </>
              )}

              {parts.trouble && (
                <>
                  <button
                    type="button"
                    onClick={() => setTroubleOpen((v) => !v)}
                    aria-expanded={troubleOpen}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-[15px] text-ink transition hover:border-accent"
                  >
                    <span className="flex items-center gap-3">
                      <Wrench className="h-5 w-5 shrink-0" strokeWidth={1.7} />
                      Troubleshooting &amp; Fix Suggestions
                    </span>
                    <ChevronDown className={`h-4 w-4 shrink-0 transition ${troubleOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {troubleOpen && (
                    <div className="rounded-xl border border-line bg-white p-4">
                      <RichMarkdown content={parts.trouble} />
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="min-w-0 space-y-5">
            {parts.visual && (
              <div className={card}>
                <div className="flex items-center gap-3 bg-slate-100 px-4 py-3 text-[15px] font-semibold text-ink">
                  <BookOpen className="h-5 w-5" strokeWidth={1.7} />
                  Visual Study &amp; Explanation
                </div>
                <div className="p-4">
                  <RichMarkdown content={parts.visual} />
                </div>
              </div>
            )}

            {!imageSrc && parts.trouble && (
              <div className={card}>
                <div className="flex items-center gap-3 bg-slate-100 px-4 py-3 text-[15px] font-semibold text-ink">
                  <Wrench className="h-5 w-5" strokeWidth={1.7} />
                  Troubleshooting &amp; Fix Suggestions
                </div>
                <div className="p-4">
                  <RichMarkdown content={parts.trouble} />
                </div>
              </div>
            )}

            {(editing || parts.summary || (!parts.visual && !rawContent)) && (
              <div className={card}>
                <div className="flex items-center gap-3 bg-slate-100 px-4 py-3 text-[15px] font-semibold text-ink">
                  <Sparkles className="h-5 w-5" strokeWidth={1.7} />
                  Summary &amp; Insights
                </div>
                <div className="p-4">
                  {editing ? (
                    <textarea
                      rows={6}
                      value={summary}
                      onChange={(e) => setSummary(e.target.value)}
                      placeholder="Supports Markdown and LaTeX ($...$ / $$...$$)..."
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs leading-relaxed text-ink focus:border-accent focus:outline-none"
                    />
                  ) : parts.summary ? (
                    <RichMarkdown content={parts.summary} />
                  ) : (
                    <p className="text-sm italic text-muted">No AI summary yet.</p>
                  )}
                </div>
              </div>
            )}

            {(editing || rawContent) && (
              <div className={card}>
                <div className="flex items-center gap-3 bg-slate-100 px-4 py-3 text-[15px] font-semibold text-ink">
                  <FileText className="h-5 w-5" strokeWidth={1.7} />
                  Original Content &amp; Notes
                </div>
                <div className="p-4">
                  {editing ? (
                    <textarea
                      rows={imageSrc ? 4 : 8}
                      value={rawContent}
                      onChange={(e) => setRawContent(e.target.value)}
                      placeholder="Write thoughts, takeaways, or edit captured text..."
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-ink focus:border-accent focus:outline-none"
                    />
                  ) : (
                    <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-ink">{rawContent}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tags + date */}
      <div className="relative z-10 flex flex-wrap items-center gap-2.5 border-t border-line bg-white px-5 py-3.5 md:px-6">
        <span className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-ink">
          <Calendar className="h-4 w-4" />
          {captured.toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>

        {concepts.map((concept) => (
          <span
            key={concept}
            className="inline-flex items-center gap-2 rounded-xl bg-chip px-3 py-1.5 text-sm text-ink"
          >
            {concept}
            <button
              type="button"
              onClick={() => setConcepts(concepts.filter((c) => c !== concept))}
              title={`Remove ${concept}`}
              className="text-muted transition hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}

        {addingTag ? (
          <form onSubmit={addTag} className="inline-flex items-center gap-1.5">
            <input
              autoFocus
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setAddingTag(false)}
              placeholder="Tag name"
              className="w-32 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              title="Add tag"
              className="rounded-lg bg-navy p-1.5 text-white hover:bg-navy-hi"
            >
              <Check className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAddingTag(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-ink transition hover:border-accent hover:text-accent"
          >
            <Plus className="h-4 w-4" />
            Add tag
          </button>
        )}

        <div className="relative ml-auto">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            title="More"
            aria-expanded={moreOpen}
            className="rounded-xl border border-slate-300 bg-white p-1.5 text-ink transition hover:bg-slate-100"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>
          {moreOpen && (
            <>
              <button
                type="button"
                aria-label="Close menu"
                className="fixed inset-0 z-30 cursor-default"
                onClick={() => setMoreOpen(false)}
              />
              <div className="absolute bottom-full right-0 z-40 mb-2 w-48 overflow-hidden rounded-xl border border-line bg-white p-1.5 shadow-xl">
                <MenuItem icon={<Link2 className="h-4 w-4" />} onClick={handleCopyLink}>
                  Copy link
                </MenuItem>
                <MenuItem
                  icon={<Download className="h-4 w-4" />}
                  onClick={() => {
                    setMoreOpen(false);
                    handleExport();
                  }}
                >
                  Export Markdown
                </MenuItem>
                <MenuItem icon={<Trash2 className="h-4 w-4" />} onClick={handleDelete} danger>
                  Delete memory
                </MenuItem>
              </div>
            </>
          )}
        </div>
      </div>

      {toast && (
        <div className="pointer-events-none absolute bottom-20 left-1/2 z-20 -translate-x-1/2 rounded-full bg-navy px-4 py-2 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {lightbox && imageSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-6"
          onClick={() => setLightbox(false)}
        >
          <button
            type="button"
            onClick={() => setLightbox(false)}
            title="Close"
            className="absolute right-5 top-5 rounded-full bg-white/15 p-2 text-white transition hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={imageSrc}
            alt={title}
            onClick={(e) => e.stopPropagation()}
            className="max-h-full max-w-full rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}

function MenuItem({
  icon,
  onClick,
  danger = false,
  children,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${
        danger ? 'text-rose-600 hover:bg-rose-50' : 'text-ink hover:bg-accent-soft'
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

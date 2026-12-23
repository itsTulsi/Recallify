'use client';

import { useEffect, useState } from 'react';
import type { CaptureType, Notebook } from '@recallify/shared';
import type { CreateCapturePayload } from '@/lib/recallify-client';
import { ScreenRegionModal } from './ScreenRegionModal';
import {
  Camera,
  Crop,
  FileText,
  FileUp,
  Globe,
  Highlighter,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

type ComposerMode = CaptureType | 'pdf';

interface CaptureComposerModalProps {
  open: boolean;
  initialType?: CaptureType;
  notebooks: Notebook[];
  onClose: () => void;
  onSubmit: (payload: CreateCapturePayload) => Promise<void>;
}

const TABS: Array<{ type: ComposerMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { type: 'note', label: 'Quick Note', icon: FileText },
  { type: 'screenshot', label: 'Screenshot', icon: Camera },
  { type: 'pdf', label: 'PDF / Slides', icon: FileUp },
  { type: 'webpage', label: 'Webpage', icon: Globe },
  { type: 'highlight', label: 'Highlight', icon: Highlighter },
];

export function CaptureComposerModal({
  open,
  initialType,
  notebooks,
  onClose,
  onSubmit,
}: CaptureComposerModalProps) {
  const [mode, setMode] = useState<ComposerMode>(initialType ?? 'note');
  const [pdfFileName, setPdfFileName] = useState<string>('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [notebookId, setNotebookId] = useState<string>('');
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('image/png');
  const [extractingUrl, setExtractingUrl] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [capturedFrame, setCapturedFrame] = useState<string | null>(null);
  const [regionOpen, setRegionOpen] = useState(false);

  useEffect(() => {
    if (open && initialType) {
      setMode(initialType);
    }
  }, [open, initialType]);

  useEffect(() => {
    if (!open) return;
    function handlePaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (!file) continue;
          setMode('screenshot');
          readFileAsDataUrl(file);
        }
      }
    }
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open]);

  if (!open) return null;

  function readFileAsDataUrl(file: File) {
    if (file.size > 12 * 1024 * 1024) {
      setError('File exceeds 12 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageBase64(reader.result);
        setImageMimeType(file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png'));
        if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
          setPdfFileName(file.name);
          if (!title) setTitle(file.name.replace(/\.pdf$/i, ''));
        }
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleCaptureScreenRegion() {
    setError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('Screen capture is not supported in this browser. Paste or upload an image instead.');
      return;
    }

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'monitor' } as MediaTrackConstraints,
        audio: false,
      });

      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();

      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        setCapturedFrame(canvas.toDataURL('image/png'));
        setMode('screenshot');
        setRegionOpen(true);
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError' && err.name !== 'NotAllowedError') {
        setError(err.message);
      }
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
    }
  }

  async function fetchFromSourceUrl(urlToFetch: string) {
    const res = await fetch('/api/extract-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: urlToFetch }),
    });
    const data = (await res.json()) as {
      kind?: 'image' | 'webpage';
      title?: string;
      text?: string;
      imageBase64?: string;
      imageMimeType?: string;
      error?: string;
    };
    if (!res.ok) throw new Error(data.error || 'Could not fetch URL');
    return data;
  }

  async function handleFetchUrl() {
    if (!sourceUrl.trim()) return;
    setExtractingUrl(true);
    setError(null);
    try {
      const data = await fetchFromSourceUrl(sourceUrl.trim());
      if (data.kind === 'image' && data.imageBase64) {
        setMode('screenshot');
        setImageBase64(data.imageBase64);
        setImageMimeType(data.imageMimeType || 'image/png');
        setContent('');
        if (data.title && !title) setTitle(data.title);
      } else {
        if (data.title && !title) setTitle(data.title);
        if (data.text) setContent(data.text);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract URL');
    } finally {
      setExtractingUrl(false);
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    let finalType: CaptureType = mode === 'pdf' ? 'note' : mode;
    let finalImageBase64 = imageBase64;
    let finalImageMime = imageMimeType;
    let finalTitle = title.trim();
    let finalContent = content.trim();
    const trimmedUrl = sourceUrl.trim();

    const looksLikeImageUrl = /\.(png|jpe?g|webp|gif|bmp)(\?.*)?$/i.test(trimmedUrl);

    if (mode === 'pdf' && !finalImageBase64) {
      setError('Please choose a PDF lecture deck or document to upload.');
      return;
    }
    if (finalType === 'screenshot' && !finalImageBase64 && !trimmedUrl) {
      setError('Please upload, paste (Ctrl+V), enter an image URL, or capture a screen region.');
      return;
    }
    if (mode !== 'pdf' && finalType !== 'screenshot' && !finalContent && !trimmedUrl) {
      setError('Please enter content or a URL to capture.');
      return;
    }

    setSubmitting(true);
    try {
      // Auto-fetch image if user pasted an image URL and clicked Save directly
      if (
        trimmedUrl &&
        !finalImageBase64 &&
        ((finalType === 'screenshot') || (finalType === 'webpage' && looksLikeImageUrl && !finalContent))
      ) {
        const fetched = await fetchFromSourceUrl(trimmedUrl);
        if (fetched.kind === 'image' && fetched.imageBase64) {
          finalType = 'screenshot';
          finalImageBase64 = fetched.imageBase64;
          finalImageMime = fetched.imageMimeType || 'image/png';
          if (!finalTitle && fetched.title) finalTitle = fetched.title;
        } else if (finalType === 'screenshot') {
          throw new Error('The supplied Source URL did not return a valid image.');
        }
      }

      await onSubmit({
        type: finalType,
        title: finalTitle || undefined,
        raw_content: finalContent || null,
        source_url: trimmedUrl || null,
        notebook_id: notebookId || null,
        image_base64: finalImageBase64,
        image_mime_type: finalImageMime,
      });
      setTitle('');
      setContent('');
      setSourceUrl('');
      setNotebookId('');
      setImageBase64(null);
      setPdfFileName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Capture failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/75 p-4 backdrop-blur-xs">
        <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#CBD5E1]/40 bg-white text-[#0F172A] shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#2A3F66] bg-[#14264A] px-6 py-4 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#A9C0F5]" />
              <h2 className="text-base font-semibold">Capture to Recallify</h2>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#A9C0F5] transition hover:bg-[#243B6B] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="p-6">
            {/* Mode Tabs */}
            <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {TABS.map(({ type: t, label, icon: Icon }) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setMode(t);
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    mode === t
                      ? 'border-[#2F6FEB] bg-[#14264A] text-white shadow-xs'
                      : 'border-[#CBD5E1]/30 bg-white/70 text-[#475569] hover:bg-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-4">
              {mode !== 'pdf' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#475569]">
                    Source URL {mode === 'webpage' ? '(required for extraction)' : '(optional)'}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 rounded-xl border border-[#CBD5E1]/40 bg-white/85 px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2F6FEB] focus:bg-white focus:outline-none"
                    />
                    {(mode === 'webpage' || mode === 'screenshot') && (
                      <button
                        type="button"
                        disabled={extractingUrl || !sourceUrl}
                        onClick={handleFetchUrl}
                        className="rounded-xl bg-[#14264A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#243B6B] disabled:opacity-40"
                      >
                        {extractingUrl
                          ? 'Fetching...'
                          : mode === 'screenshot'
                            ? 'Fetch Image'
                            : 'Fetch & Extract'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {mode === 'pdf' && (
                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold text-[#475569]">
                    Upload Lecture Slides or PDF Document (up to 12 MB)
                  </label>
                  {imageBase64 && imageMimeType.includes('pdf') ? (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-300 bg-slate-50 px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileUp className="h-5 w-5 shrink-0 text-[#2F6FEB]" />
                        <span className="truncate text-sm font-semibold text-[#0F172A]">
                          {pdfFileName || 'lecture-slides.pdf'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setImageBase64(null);
                          setPdfFileName('');
                        }}
                        className="rounded-lg bg-[#14264A] px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#CBD5E1]/60 bg-white/70 py-8 text-center transition hover:border-[#2F6FEB] hover:bg-white">
                      <FileUp className="mb-2 h-6 w-6 text-[#14264A]" />
                      <span className="text-sm font-semibold text-[#0F172A]">
                        Click to choose a PDF file or lecture slide deck
                      </span>
                      <span className="mt-1 text-xs text-[#64748B]">
                        Recallify reads equations, diagrams &amp; slides and creates structured notes
                      </span>
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) readFileAsDataUrl(file);
                        }}
                      />
                    </label>
                  )}
                </div>
              )}

              {mode === 'screenshot' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#475569]">
                      Upload, Paste (Ctrl+V), or Capture Screen Region
                    </label>
                    <button
                      type="button"
                      onClick={handleCaptureScreenRegion}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#14264A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#243B6B]"
                    >
                      <Crop className="h-3.5 w-3.5 text-[#A9C0F5]" />
                      Capture Screen Region
                    </button>
                  </div>

                  {imageBase64 && !imageMimeType.includes('pdf') ? (
                    <div className="relative overflow-hidden rounded-xl border border-[#CBD5E1]/40 bg-[#0B1220] p-2">
                      <img src={imageBase64} alt="Preview" className="max-h-60 w-full rounded-lg object-contain" />
                      <button
                        type="button"
                        onClick={() => setImageBase64(null)}
                        className="absolute right-3 top-3 rounded-lg bg-[#14264A] px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#CBD5E1]/50 bg-white/60 py-8 text-center transition hover:border-[#2F6FEB] hover:bg-white/85">
                      <Upload className="mb-2 h-6 w-6 text-[#1E293B]" />
                      <span className="text-sm font-semibold text-[#0F172A]">
                        Drop an image, click to browse, or press Ctrl+V
                      </span>
                      <span className="mt-1 text-xs text-[#64748B]">PNG, JPG, WebP</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) readFileAsDataUrl(file);
                        }}
                      />
                    </label>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Title (leave blank to auto-generate with AI)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Optional title..."
                  className="w-full rounded-xl border border-[#CBD5E1]/40 bg-white/85 px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2F6FEB] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  {mode === 'screenshot' || mode === 'pdf'
                    ? 'Personal context / focus question (optional)'
                    : mode === 'highlight'
                      ? 'Highlighted passage'
                      : 'Content / Notes'}
                </label>
                <textarea
                  rows={mode === 'screenshot' || mode === 'pdf' ? 2 : 5}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={
                    mode === 'highlight'
                      ? 'Paste the highlighted quote or snippet...'
                      : mode === 'pdf'
                        ? 'Optional note (e.g. "Focus on exam formulas from lecture 5")...'
                        : mode === 'screenshot'
                          ? 'Add any personal thoughts about this screenshot...'
                          : 'Write a quick note, paste article text, or record an insight...'
                  }
                  className="w-full rounded-xl border border-[#CBD5E1]/40 bg-white/85 p-3 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2F6FEB] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">Notebook</label>
                <select
                  value={notebookId}
                  onChange={(e) => setNotebookId(e.target.value)}
                  className="w-full rounded-xl border border-[#CBD5E1]/40 bg-white/85 px-3 py-2 text-sm text-[#0F172A] focus:border-[#2F6FEB] focus:bg-white focus:outline-none"
                >
                  <option value="">Auto-categorize with AI</option>
                  {notebooks.map((nb) => (
                    <option key={nb.id} value={nb.id}>
                      {nb.name}
                    </option>
                  ))}
                </select>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-xl bg-[#14264A] px-5 py-2 text-sm font-semibold text-white ring-1 ring-[#14264A] transition hover:bg-[#1E3668] disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Analyzing &amp; Saving...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Save &amp; Analyze
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <ScreenRegionModal
        open={regionOpen}
        frameDataUrl={capturedFrame}
        onCancel={() => {
          setRegionOpen(false);
          setCapturedFrame(null);
        }}
        onConfirm={(cropped) => {
          setImageBase64(cropped);
          setImageMimeType('image/png');
          setRegionOpen(false);
          setCapturedFrame(null);
        }}
      />
    </>
  );
}

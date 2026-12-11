'use client';

import { useEffect, useState } from 'react';
import type { CaptureType, Notebook } from '@recallify/shared';
import type { CreateCapturePayload } from '@/lib/recallify-client';
import { Camera, FileText, Globe, Highlighter, Loader2, Sparkles, Upload, X } from 'lucide-react';

interface CaptureComposerModalProps {
  open: boolean;
  notebooks: Notebook[];
  onClose: () => void;
  onSubmit: (payload: CreateCapturePayload) => Promise<void>;
}

const TABS: Array<{ type: CaptureType; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { type: 'note', label: 'Quick Note', icon: FileText },
  { type: 'screenshot', label: 'Screenshot / Image', icon: Camera },
  { type: 'webpage', label: 'Webpage URL', icon: Globe },
  { type: 'highlight', label: 'Highlight', icon: Highlighter },
];

export function CaptureComposerModal({
  open,
  notebooks,
  onClose,
  onSubmit,
}: CaptureComposerModalProps) {
  const [type, setType] = useState<CaptureType>('note');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [notebookId, setNotebookId] = useState<string>('');
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('image/png');
  const [extractingUrl, setExtractingUrl] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function handlePaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (!file) continue;
          setType('screenshot');
          readFileAsDataUrl(file);
        }
      }
    }
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open]);

  if (!open) return null;

  function readFileAsDataUrl(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageBase64(reader.result);
        setImageMimeType(file.type || 'image/png');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleFetchUrl() {
    if (!sourceUrl.trim()) return;
    setExtractingUrl(true);
    setError(null);
    try {
      const res = await fetch('/api/extract-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: sourceUrl.trim() }),
      });
      const data = (await res.json()) as { title?: string; text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not fetch URL');
      if (data.title && !title) setTitle(data.title);
      if (data.text) setContent(data.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract webpage');
    } finally {
      setExtractingUrl(false);
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (type === 'screenshot' && !imageBase64) {
      setError('Please upload or paste (Ctrl+V) a screenshot/image.');
      return;
    }
    if (type !== 'screenshot' && !content.trim() && !sourceUrl.trim()) {
      setError('Please enter content or a URL to capture.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        type,
        title: title.trim() || undefined,
        raw_content: content.trim() || null,
        source_url: sourceUrl.trim() || null,
        notebook_id: notebookId || null,
        image_base64: imageBase64,
        image_mime_type: imageMimeType,
      });
      setTitle('');
      setContent('');
      setSourceUrl('');
      setNotebookId('');
      setImageBase64(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Capture failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-[#262f49] bg-[#121624] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-indigo-400" />
            <h2 className="text-lg font-semibold text-white">Capture to Recallify</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="mb-5 grid grid-cols-4 gap-2">
          {TABS.map(({ type: t, label, icon: Icon }) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                type === t
                  ? 'border-indigo-500/60 bg-indigo-600/20 text-indigo-200'
                  : 'border-[#232b42] bg-[#161b2d] text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4">
          {/* Source URL row */}
          {(type === 'webpage' || type === 'highlight' || type === 'note' || type === 'screenshot') && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                Source URL {type === 'webpage' ? '(required for extraction)' : '(optional)'}
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
                />
                {type === 'webpage' && (
                  <button
                    type="button"
                    disabled={extractingUrl || !sourceUrl}
                    onClick={handleFetchUrl}
                    className="rounded-xl border border-indigo-500/40 bg-indigo-600/20 px-3 py-2 text-xs font-medium text-indigo-200 hover:bg-indigo-600/30 disabled:opacity-40"
                  >
                    {extractingUrl ? 'Extracting...' : 'Fetch & Extract'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Screenshot upload/paste */}
          {type === 'screenshot' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                Upload or Paste (Ctrl+V) Screenshot — AI will study its contents, explain it, and extract text
              </label>
              {imageBase64 ? (
                <div className="relative overflow-hidden rounded-xl border border-[#262f49] bg-[#0b0d14]">
                  <img src={imageBase64} alt="Preview" className="max-h-60 w-full object-contain" />
                  <button
                    type="button"
                    onClick={() => setImageBase64(null)}
                    className="absolute right-2 top-2 rounded-lg bg-black/70 px-2 py-1 text-xs text-white hover:bg-rose-600"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#2b3554] bg-[#0d101b] py-8 text-center transition hover:border-indigo-500/60">
                  <Upload className="mb-2 h-6 w-6 text-indigo-400" />
                  <span className="text-sm text-slate-300">Drop an image, click to browse, or press Ctrl+V</span>
                  <span className="mt-1 text-xs text-slate-500">PNG, JPG, WebP</span>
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

          {/* Title */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              Title (leave blank to auto-generate with AI)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional title..."
              className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Content */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              {type === 'screenshot'
                ? 'Personal context / caption (optional)'
                : type === 'highlight'
                  ? 'Highlighted passage'
                  : 'Content / Notes'}
            </label>
            <textarea
              rows={type === 'screenshot' ? 2 : 5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                type === 'highlight'
                  ? 'Paste the highlighted quote or snippet...'
                  : type === 'screenshot'
                    ? 'Add any personal thoughts about this screenshot...'
                    : 'Write a quick note, paste article text, or record an insight...'
              }
              className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] p-3 text-sm text-white placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Notebook selection */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Notebook</label>
            <select
              value={notebookId}
              onChange={(e) => setNotebookId(e.target.value)}
              className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="">✨ Auto-categorize with AI</option>
              {notebooks.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.name}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing & Saving...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Save & Analyze
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

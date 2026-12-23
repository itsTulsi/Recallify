'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useWorkspace } from '@/context/WorkspaceContext';
import { createCaptureWithAI } from '@/lib/recallify-client';
import {
  Camera,
  Check,
  Copy,
  Loader2,
  Share2,
  Smartphone,
  Sparkles,
  Upload,
} from 'lucide-react';

const SHARE_DB = 'recallify_share_handoff';
const SHARE_STORE = 'pending_shares';

interface SharedPayload {
  title?: string;
  text?: string;
  url?: string;
  fileDataUrl?: string | null;
  fileMimeType?: string | null;
  fileName?: string | null;
}

function readPendingShareFromIdb(): Promise<SharedPayload | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    const req = indexedDB.open(SHARE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(SHARE_STORE)) {
        req.result.createObjectStore(SHARE_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHARE_STORE)) return resolve(null);
      const tx = db.transaction(SHARE_STORE, 'readwrite');
      const store = tx.objectStore(SHARE_STORE);
      const getReq = store.get('latest');
      getReq.onsuccess = () => {
        const val = (getReq.result as SharedPayload | undefined) ?? null;
        if (val) store.delete('latest');
        resolve(val);
      };
      getReq.onerror = () => resolve(null);
    };
    req.onerror = () => resolve(null);
  });
}

export default function PhoneSharePage() {
  const params = useSearchParams();
  const { accessToken, userEmail, refresh, openCapture, openAuth } = useWorkspace();

  const [title, setTitle] = useState(params.get('title') ?? '');
  const [text, setText] = useState(params.get('text') ?? '');
  const [url, setUrl] = useState(params.get('url') ?? '');
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('image/png');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [origin, setOrigin] = useState('https://recallify-virid.vercel.app');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
    if (params.get('shared') === '1') {
      readPendingShareFromIdb().then((payload) => {
        if (!payload) return;
        if (payload.title) setTitle(payload.title);
        if (payload.text) setText(payload.text);
        if (payload.url) setUrl(payload.url);
        if (payload.fileDataUrl) {
          setImageBase64(payload.fileDataUrl);
          setImageMimeType(payload.fileMimeType || 'image/png');
        }
      });
    }
  }, [params]);

  function handleFileChange(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageBase64(reader.result);
        setImageMimeType(file.type || 'image/png');
        if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''));
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!imageBase64 && !text.trim() && !url.trim()) {
      setError('Pick a screenshot/photo or paste text or a link to save.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const type = imageBase64 ? 'screenshot' : url.trim() ? 'webpage' : 'note';
      const created = await createCaptureWithAI(
        {
          type,
          title: title.trim() || undefined,
          raw_content: text.trim() || null,
          source_url: url.trim() || null,
          image_base64: imageBase64,
          image_mime_type: imageMimeType,
        },
        accessToken
      );
      await refresh();
      openCapture(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save capture.');
    } finally {
      setSaving(false);
    }
  }

  function copyText(key: string, value: string) {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  }

  const shortcutEndpoint = `${origin}/api/share-ingest`;
  const iosUrlScheme = `${origin}/share?url=URL&title=TITLE&text=TEXT`;

  return (
    <div className="h-full overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-white p-6 shadow-xs">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy text-white">
              <Smartphone className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-ink">
                Mobile App &amp; Phone Share Sheet
              </h1>
              <p className="text-sm text-muted">
                Install Recallify on Android or iPhone and send screenshots directly into your study library.
              </p>
            </div>
          </div>
        </div>

        {/* Direct Share / Quick Save Form */}
        <form onSubmit={handleSave} className="space-y-4 rounded-3xl border border-line bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">Quick Share or Upload from Phone</h2>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-accent">
              <Camera className="h-4 w-4 text-accent" />
              Take Photo / Choose Screenshot
              <input
                type="file"
                accept="image/*,application/pdf"
                capture="environment"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
            </label>
          </div>

          {imageBase64 && (
            <div className="overflow-hidden rounded-2xl border border-line bg-canvas p-3">
              {imageMimeType.includes('pdf') ? (
                <div className="text-xs font-semibold text-navy">PDF ready for AI study ({title || 'document.pdf'})</div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageBase64} alt="Shared preview" className="max-h-64 rounded-xl object-contain" />
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (optional — AI generates if blank)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
            />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Shared link (optional)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste notes or shared text..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
          />

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-hi disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {saving ? 'Analyzing…' : 'Save & Analyze'}
            </button>
          </div>
        </form>

        {/* Android vs iPhone Setup Instructions */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section className="space-y-3 rounded-3xl border border-line bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2 text-base font-bold text-ink">
              <Upload className="h-5 w-5 text-accent" />
              Android (Installable PWA Share Target)
            </div>
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted">
              <li>
                Open <strong>{origin}</strong> in Chrome on Android and tap{' '}
                <strong>Menu (⋮) → Install app</strong> (or Add to Home screen).
              </li>
              <li>
                Once installed, tap <strong>Share</strong> on any screenshot, photo, PDF, or webpage anywhere on your phone and pick <strong>Recallify</strong>!
              </li>
              <li>
                Recallify opens straight here with the screenshot preloaded for 1-tap AI study.
              </li>
            </ol>
          </section>

          <section className="space-y-3 rounded-3xl border border-line bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2 text-base font-bold text-ink">
              <Share2 className="h-5 w-5 text-accent" />
              iPhone / iPad (iOS Share Sheet Shortcut)
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Safari on iOS uses Apple Shortcuts instead of Android Web Share Target. Add Recallify to Home Screen in Safari (<strong>Share → Add to Home Screen</strong>), then create a 2-step Apple Shortcut with <strong>Show in Share Sheet</strong> enabled:
            </p>
            <div className="space-y-2 rounded-2xl border border-line bg-canvas p-3 text-xs">
              <div className="font-semibold text-navy">Option A — Direct background upload (requires Sign In):</div>
              <div className="flex items-center justify-between gap-2">
                <code className="truncate text-[11px] text-ink">POST {shortcutEndpoint}</code>
                <button
                  type="button"
                  onClick={() => copyText('ep', shortcutEndpoint)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 font-semibold text-navy shadow-2xs"
                >
                  {copiedKey === 'ep' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  Copy
                </button>
              </div>
              {userEmail && accessToken ? (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-muted">Authorization: Bearer &lt;token&gt;</span>
                  <button
                    type="button"
                    onClick={() => copyText('tok', `Bearer ${accessToken}`)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-navy px-2 py-1 font-semibold text-white"
                  >
                    {copiedKey === 'tok' ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                    Copy Header
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openAuth}
                  className="font-semibold text-accent hover:underline"
                >
                  Sign in to get your iOS Shortcut Bearer token →
                </button>
              )}

              <div className="border-t border-line pt-2 font-semibold text-navy">
                Option B — Quick link / text share (no login needed):
              </div>
              <div className="flex items-center justify-between gap-2">
                <code className="truncate text-[11px] text-ink">{iosUrlScheme}</code>
                <button
                  type="button"
                  onClick={() => copyText('ios', iosUrlScheme)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 font-semibold text-navy shadow-2xs"
                >
                  {copiedKey === 'ios' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  Copy
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

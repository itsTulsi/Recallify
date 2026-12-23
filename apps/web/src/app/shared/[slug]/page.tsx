'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { RichMarkdown } from '@/components/RichMarkdown';
import { BookOpen, ExternalLink, Folder, Loader2, Sparkles } from 'lucide-react';

interface SharedNotebookPayload {
  notebook: {
    id: string;
    name: string;
    description: string | null;
    color: string;
    share_slug: string | null;
    shared_at: string | null;
    owner_name: string | null;
  };
  captures: Array<{
    id: string;
    type: string;
    title: string;
    summary: string | null;
    visual_explanation: string | null;
    raw_content: string | null;
    extracted_text: string | null;
    key_concepts: string[];
    source_url: string | null;
    screenshot_url: string | null;
    captured_at: string;
  }>;
}

export default function SharedNotebookPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug ?? '';
  const [data, setData] = useState<SharedNotebookPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    fetch(`/api/shared/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const json = (await res.json()) as SharedNotebookPayload & { error?: string };
        if (!res.ok) throw new Error(json.error || 'Shared notebook not found.');
        setData(json);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load shared notebook.');
      })
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-white px-4 py-4 md:px-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 text-navy">
            <BookOpen className="h-6 w-6" />
            <span className="text-lg font-bold tracking-tight">Recallify</span>
            <span className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-semibold text-navy">
              Shared Notebook
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 text-xs font-semibold text-white transition hover:bg-navy-hi"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Create your own notebook free
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 md:px-8">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-accent" />
            Loading shared study notes…
          </div>
        ) : error || !data ? (
          <div className="mx-auto max-w-md rounded-3xl border border-line bg-white p-8 text-center shadow-xs">
            <h1 className="text-lg font-bold text-ink">Notebook unavailable</h1>
            <p className="mt-2 text-sm text-muted">{error || 'This link may have expired or been made private.'}</p>
            <Link
              href="/"
              className="mt-5 inline-flex rounded-xl bg-navy px-4 py-2 text-sm font-semibold text-white"
            >
              Open Recallify
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            <section className="rounded-3xl border border-line bg-white p-6 shadow-xs">
              <div className="flex items-center gap-3">
                <Folder
                  className="h-8 w-8 shrink-0"
                  style={{ color: data.notebook.color, fill: data.notebook.color }}
                />
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-ink">{data.notebook.name}</h1>
                  <p className="text-xs text-muted">
                    {data.captures.length} {data.captures.length === 1 ? 'memory' : 'memories'}
                    {data.notebook.owner_name ? ` · Shared by ${data.notebook.owner_name}` : ''}
                  </p>
                </div>
              </div>
              {data.notebook.description && (
                <p className="mt-3 text-sm text-muted">{data.notebook.description}</p>
              )}
            </section>

            <div className="space-y-5">
              {data.captures.map((cap) => (
                <article
                  key={cap.id}
                  className="overflow-hidden rounded-3xl border border-line bg-white p-6 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-ink">{cap.title}</h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <span className="rounded-md bg-canvas px-2 py-0.5 font-semibold text-navy">
                          {cap.type}
                        </span>
                        <span>{new Date(cap.captured_at).toLocaleDateString()}</span>
                        {cap.source_url && (
                          <a
                            href={cap.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-accent hover:underline"
                          >
                            Source <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {cap.screenshot_url && !cap.screenshot_url.includes('.pdf') && (
                    <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-canvas p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={cap.screenshot_url}
                        alt={cap.title}
                        className="max-h-96 w-full rounded-xl object-contain"
                      />
                    </div>
                  )}

                  {cap.visual_explanation && (
                    <div className="mt-4 rounded-2xl border border-line bg-canvas/60 p-4 text-sm text-ink">
                      <div className="mb-1.5 text-xs font-bold uppercase tracking-wide text-navy">
                        Visual Study &amp; Explanation
                      </div>
                      <RichMarkdown content={cap.visual_explanation} />
                    </div>
                  )}

                  {cap.summary && (
                    <div className="mt-4 text-sm text-ink">
                      <RichMarkdown content={cap.summary} />
                    </div>
                  )}

                  {cap.key_concepts.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {cap.key_concepts.map((t) => (
                        <span
                          key={t}
                          className="rounded-lg bg-chip px-2.5 py-1 text-xs font-medium text-navy"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

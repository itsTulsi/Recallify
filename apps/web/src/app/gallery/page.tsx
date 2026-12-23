'use client';

import { useMemo, useState } from 'react';
import {
  dateFilterToBounds,
  isTimestampInDateBounds,
  type CaptureType,
  type DateFilterValue,
} from '@recallify/shared';
import { DateFilterPopover, EMPTY_DATE_FILTER } from '@/components/DateFilterControl';
import { ViewTransitionWrap } from '@/components/ViewTransitionWrap';
import { useWorkspace } from '@/context/WorkspaceContext';
import { captureImage, captureSnippet, isPdfCapture, TYPE_META } from '@/lib/capture-ui';
import { ArrowDown, ArrowUp, BookOpen, Clock, FileText, Image as ImageIcon, Plus, Search, Sparkles } from 'lucide-react';

function getLocalDateKey(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'unknown';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateGroupHeader(dateKey: string): string {
  if (dateKey === 'unknown') return 'Unknown date';
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d!);

  const today = new Date();
  const todayKey = getLocalDateKey(today.toISOString());
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const yesterdayKey = getLocalDateKey(yesterday.toISOString());

  const short = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  if (dateKey === todayKey) return `Today — ${short}`;
  if (dateKey === yesterdayKey) return `Yesterday — ${short}`;
  return dt.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const TYPE_FILTERS: Array<{ key: CaptureType | 'all'; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'screenshot', label: 'Screenshots' },
  { key: 'note', label: 'Notes' },
  { key: 'highlight', label: 'Highlights' },
  { key: 'webpage', label: 'Webpages' },
];

export default function GalleryPage() {
  const { captures, notebooks, loading, openCapture, openComposer } = useWorkspace();

  const [query, setQuery] = useState('');
  const [selectedType, setSelectedType] = useState<CaptureType | 'all'>('all');
  const [selectedNotebookId, setSelectedNotebookId] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilterValue>(EMPTY_DATE_FILTER);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const bounds = dateFilterToBounds(dateFilter);

    return captures
      .filter((c) => {
        if (selectedType !== 'all' && c.type !== selectedType) return false;
        if (selectedNotebookId && c.notebook_id !== selectedNotebookId) return false;
        if (!isTimestampInDateBounds(c.captured_at, bounds)) return false;
        if (q) {
          const haystack = [
            c.title,
            c.summary,
            c.visual_explanation,
            c.extracted_text,
            c.raw_content,
            c.key_concepts.join(' '),
            c.source_domain,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        sortOrder === 'newest'
          ? b.captured_at.localeCompare(a.captured_at)
          : a.captured_at.localeCompare(b.captured_at)
      );
  }, [captures, query, selectedType, selectedNotebookId, dateFilter, sortOrder]);

  const groups = useMemo(() => {
    const out: Array<{ key: string; label: string; items: typeof filtered }> = [];
    const index = new Map<string, number>();
    for (const cap of filtered) {
      const key = getLocalDateKey(cap.captured_at);
      const at = index.get(key);
      if (at !== undefined) {
        out[at]!.items.push(cap);
      } else {
        index.set(key, out.length);
        out.push({ key, label: formatDateGroupHeader(key), items: [cap] });
      }
    }
    return out;
  }, [filtered]);

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-4 px-4 pb-4 pt-5 md:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ImageIcon className="h-7 w-7" strokeWidth={1.7} />
            <div className="leading-tight">
              <h1 className="text-[22px] font-bold tracking-tight">Gallery</h1>
              <p className="text-sm text-muted">
                {filtered.length} {filtered.length === 1 ? 'memory' : 'memories'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openComposer('screenshot')}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-navy px-4 text-[15px] font-semibold text-white shadow-sm transition hover:bg-navy-hi"
          >
            <Plus className="h-4 w-4" />
            New
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter the gallery"
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {TYPE_FILTERS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setSelectedType(t.key)}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                  selectedType === t.key
                    ? 'border-navy bg-navy text-white'
                    : 'border-slate-300 bg-white text-ink hover:border-accent'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <select
            value={selectedNotebookId}
            onChange={(e) => setSelectedNotebookId(e.target.value)}
            aria-label="Notebook"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="">All notebooks</option>
            {notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.name}
              </option>
            ))}
          </select>

          <DateFilterPopover value={dateFilter} onChange={setDateFilter} align="left" />

          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest'))}
            className="inline-flex items-center gap-1.5 text-sm text-ink transition hover:text-accent"
          >
            Sort: {sortOrder === 'newest' ? 'Newest' : 'Oldest'}
            {sortOrder === 'newest' ? <ArrowDown className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 md:px-6">
        {loading && captures.length === 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-72 animate-pulse rounded-2xl border border-line bg-white" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="mx-auto mt-10 max-w-md rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <p className="text-base font-semibold text-ink">Nothing to show</p>
            <p className="mt-1 text-sm text-muted">
              {captures.length === 0
                ? 'Your captures will appear here as a visual wall.'
                : 'No memories match these filters.'}
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {groups.map((group) => (
              <section key={group.key}>
                <h2 className="mb-3 text-sm font-semibold text-muted">{group.label}</h2>
                <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 2xl:columns-4">
                  {group.items.map((cap) => {
                    const meta = TYPE_META[cap.type];
                    const TypeIcon = meta.icon;
                    const img = captureImage(cap);
                    const pdf = isPdfCapture(cap);
                    const snippet = captureSnippet(cap);

                    return (
                      <article
                        key={cap.id}
                        onClick={() => openCapture(cap.id)}
                        className="group relative mb-4 flex break-inside-avoid cursor-pointer flex-col overflow-hidden rounded-2xl border border-line bg-white transition duration-200 hover:-translate-y-0.5 hover:border-accent/60 hover:shadow-lg"
                      >
                        {img ? (
                          <ViewTransitionWrap name={`capture-${cap.id}`}>
                            <div className="relative overflow-hidden bg-slate-100">
                              <img
                                src={img}
                                alt={cap.title}
                                className="max-h-80 w-full object-cover object-top transition duration-300 group-hover:scale-[1.03]"
                              />
                              <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-2.5 py-1 text-[13px] font-medium text-accent shadow-xs">
                                <TypeIcon className="h-3.5 w-3.5" />
                                {meta.label}
                              </span>
                              {snippet && (
                                <div className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-1 bg-gradient-to-t from-slate-950/90 via-slate-950/65 to-transparent p-3 pt-10 opacity-0 transition duration-200 group-hover:translate-y-0 group-hover:opacity-100">
                                  <div className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300">
                                    <Sparkles className="h-3 w-3" />
                                    AI Study Preview
                                  </div>
                                  <p className="line-clamp-3 text-xs leading-relaxed text-white/95">{snippet}</p>
                                </div>
                              )}
                            </div>
                          </ViewTransitionWrap>
                        ) : (
                          <div className="flex items-center justify-between px-4 pt-4">
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-chip px-2.5 py-1 text-[13px] font-medium text-accent">
                              {pdf ? <FileText className="h-3.5 w-3.5" /> : <TypeIcon className="h-3.5 w-3.5" />}
                              {pdf ? 'PDF Slides' : meta.label}
                            </span>
                          </div>
                        )}

                        <div className="flex flex-1 flex-col gap-2 p-4">
                          <h3 className="text-[16px] font-bold leading-snug text-ink">{cap.title}</h3>
                          {snippet && (
                            <p className={img ? 'line-clamp-2 text-sm leading-snug text-slate-600' : 'line-clamp-5 text-sm leading-snug text-slate-600'}>
                              {snippet}
                            </p>
                          )}

                          {cap.key_concepts.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {cap.key_concepts.slice(0, 4).map((concept) => (
                                <span
                                  key={concept}
                                  className="max-w-[140px] truncate rounded-full bg-chip px-2.5 py-0.5 text-xs text-slate-700"
                                >
                                  {concept}
                                </span>
                              ))}
                              {cap.key_concepts.length > 4 && (
                                <span className="px-1 text-xs text-muted">+{cap.key_concepts.length - 4}</span>
                              )}
                            </div>
                          )}

                          <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px] text-slate-600">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="h-4 w-4" />
                              {new Date(cap.captured_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {cap.notebook && (
                              <span className="inline-flex min-w-0 items-center gap-1.5">
                                <BookOpen className="h-4 w-4 shrink-0" />
                                <span className="truncate">{cap.notebook.name}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

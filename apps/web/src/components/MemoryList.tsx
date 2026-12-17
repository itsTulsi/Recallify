'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { DateFilterValue } from '@recallify/shared';
import type { LocalCapture } from '@/lib/local-db';
import { captureImage, captureSnippet, formatListDate, TYPE_META } from '@/lib/capture-ui';
import { DateFilterPopover } from './DateFilterControl';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Clock,
  Plus,
  SlidersHorizontal,
  Star,
} from 'lucide-react';

export type ListTab = 'all' | 'visual' | 'queue';

interface TypeLink {
  key: string;
  label: string;
  href: string;
  active: boolean;
}

interface MemoryListProps {
  heading: string;
  headingIcon: React.ReactNode;
  captures: LocalCapture[];
  selectedId: string | null;
  loading: boolean;
  activeTab: ListTab;
  queueCount: number;
  onTabChange: (tab: ListTab) => void;
  sortOrder: 'newest' | 'oldest';
  onToggleSort: () => void;
  dateFilter: DateFilterValue;
  onDateFilterChange: (next: DateFilterValue) => void;
  typeLinks: TypeLink[];
  hasFilters: boolean;
  starred: Set<string>;
  onToggleStar: (id: string) => void;
  onSelect: (id: string) => void;
  onNew: () => void;
}

export function MemoryList({
  heading,
  headingIcon,
  captures,
  selectedId,
  loading,
  activeTab,
  queueCount,
  onTabChange,
  sortOrder,
  onToggleSort,
  dateFilter,
  onDateFilterChange,
  typeLinks,
  hasFilters,
  starred,
  onToggleStar,
  onSelect,
  onNew,
}: MemoryListProps) {
  const [filterOpen, setFilterOpen] = useState(false);

  const tabs: Array<{ key: ListTab; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'visual', label: 'Visual / OCR' },
    { key: 'queue', label: 'Offline Queue' },
  ];

  return (
    <section className="flex h-full min-h-0 w-full flex-col md:w-[380px] md:shrink-0 xl:w-[400px]">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-1 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center text-ink">{headingIcon}</span>
          <div className="min-w-0 leading-tight">
            <h1 className="truncate text-[22px] font-bold tracking-tight text-ink">{heading}</h1>
            <p className="text-sm text-muted">
              {captures.length} {captures.length === 1 ? 'memory' : 'memories'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onNew}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-navy px-4 text-[15px] font-semibold text-white shadow-sm transition hover:bg-navy-hi"
        >
          <Plus className="h-4 w-4" />
          New
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 pb-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onTabChange(tab.key)}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition ${
                  active
                    ? 'border-navy bg-navy text-white'
                    : 'border-slate-300 bg-white text-ink hover:border-accent'
                }`}
              >
                {tab.label}
                {tab.key === 'queue' && queueCount > 0 && (
                  <span
                    className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold ${
                      active ? 'bg-white text-navy' : 'bg-navy text-white'
                    }`}
                  >
                    {queueCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setFilterOpen((v) => !v)}
            title="Filter by memory type"
            aria-expanded={filterOpen}
            className={`rounded-lg p-2 transition hover:bg-slate-200 ${hasFilters ? 'text-accent' : 'text-ink'}`}
          >
            <SlidersHorizontal className="h-5 w-5" />
          </button>
          {filterOpen && (
            <>
              <button
                type="button"
                aria-label="Close filters"
                className="fixed inset-0 z-30 cursor-default"
                onClick={() => setFilterOpen(false)}
              />
              <div className="absolute right-0 top-full z-40 mt-1 w-52 overflow-hidden rounded-xl border border-line bg-white p-1.5 shadow-xl">
                <div className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-muted">Memory type</div>
                {typeLinks.map((t) => (
                  <Link
                    key={t.key}
                    href={t.href}
                    onClick={() => setFilterOpen(false)}
                    className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm text-ink transition hover:bg-accent-soft"
                  >
                    {t.label}
                    {t.active && <Check className="h-4 w-4 text-accent" />}
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Sort + date */}
      <div className="flex items-center justify-between gap-2 pb-3 pl-1">
        <button
          type="button"
          onClick={onToggleSort}
          className="inline-flex items-center gap-1.5 text-sm text-ink transition hover:text-accent"
        >
          Sort: {sortOrder === 'newest' ? 'Newest' : 'Oldest'}
          {sortOrder === 'newest' ? <ArrowDown className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" />}
        </button>
        <DateFilterPopover value={dateFilter} onChange={onDateFilterChange} />
      </div>

      {/* Cards */}
      <div className="-mr-2 min-h-0 flex-1 space-y-3 overflow-y-auto pb-4 pr-2">
        {loading && captures.length === 0 ? (
          [0, 1, 2].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl border border-line bg-white" />
          ))
        ) : captures.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <p className="text-sm font-semibold text-ink">No memories here</p>
            <p className="mt-1 text-sm text-muted">
              {hasFilters || activeTab !== 'all'
                ? 'Nothing matches the current filters.'
                : 'Capture a note, screenshot, highlight or webpage to get started.'}
            </p>
          </div>
        ) : (
          captures.map((cap) => {
            const meta = TYPE_META[cap.type];
            const TypeIcon = meta.icon;
            const thumb = captureImage(cap);
            const snippet = captureSnippet(cap);
            const active = cap.id === selectedId;
            const shown = cap.key_concepts.slice(0, 1 + (thumb ? 0 : 1));
            const extra = cap.key_concepts.length - shown.length;
            const isStarred = starred.has(cap.id);

            return (
              <article
                key={cap.id}
                onClick={() => onSelect(cap.id)}
                className={`cursor-pointer rounded-2xl border bg-white p-4 transition ${
                  active
                    ? 'border-[#3B82F6] bg-linear-to-br from-[#EAF2FF] to-[#D6E6FF] shadow-[0_8px_20px_-10px_rgba(59,130,246,0.55)] ring-1 ring-[#3B82F6]'
                    : 'border-line hover:border-[#BFD3F5] hover:bg-[#F5F8FF] hover:shadow-sm'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="line-clamp-2 text-[16px] font-bold leading-snug text-ink">{cap.title}</h2>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleStar(cap.id);
                        }}
                        title={isStarred ? 'Remove from favourites' : 'Add to favourites'}
                        aria-pressed={isStarred}
                        className="-mr-1 -mt-0.5 shrink-0 rounded-md p-1 text-ink transition hover:bg-slate-100"
                      >
                        <Star
                          className={`h-[18px] w-[18px] ${isStarred ? 'fill-amber-400 text-amber-500' : ''}`}
                          strokeWidth={1.8}
                        />
                      </button>
                    </div>
                    {snippet && <p className="mt-1.5 line-clamp-2 text-sm leading-snug text-slate-600">{snippet}</p>}
                  </div>
                  {thumb && (
                    <img
                      src={thumb}
                      alt=""
                      className="mt-7 h-14 w-16 shrink-0 rounded-lg border border-line bg-slate-100 object-cover"
                    />
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-chip px-2.5 py-1 text-[13px] font-medium text-accent">
                    <TypeIcon className="h-3.5 w-3.5" />
                    {meta.label}
                  </span>
                  {shown.map((concept) => (
                    <span
                      key={concept}
                      className="max-w-[140px] truncate rounded-full bg-chip px-2.5 py-1 text-[13px] text-slate-700"
                    >
                      {concept}
                    </span>
                  ))}
                  {extra > 0 && <span className="px-1 text-[13px] text-muted">+{extra}</span>}
                </div>

                <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px] text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-4 w-4" />
                    {formatListDate(cap.captured_at)}
                  </span>
                  {cap.notebook && (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <BookOpen className="h-4 w-4 shrink-0" />
                      <span className="truncate">{cap.notebook.name}</span>
                    </span>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}

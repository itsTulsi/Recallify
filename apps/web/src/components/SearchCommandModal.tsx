'use client';

import { useEffect, useState } from 'react';
import {
  dateFilterToBounds,
  type CaptureType,
  type DateFilterValue,
  type Notebook,
  type SearchResult,
} from '@recallify/shared';
import type { LocalCapture } from '@/lib/local-db';
import { DateFilterButton, DateFilterPanel, EMPTY_DATE_FILTER } from './DateFilterControl';
import { Loader2, Search, Sparkles, X } from 'lucide-react';

interface SearchCommandModalProps {
  open: boolean;
  notebooks: Notebook[];
  onClose: () => void;
  onSearch: (
    query: string,
    filters: { type?: CaptureType; notebook_id?: string; from_date?: string; to_date?: string }
  ) => Promise<SearchResult[]>;
  onSelectCapture: (capture: LocalCapture) => void;
}

export function SearchCommandModal({
  open,
  notebooks,
  onClose,
  onSearch,
  onSelectCapture,
}: SearchCommandModalProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<CaptureType | ''>('');
  const [notebookFilter, setNotebookFilter] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilterValue>(EMPTY_DATE_FILTER);
  const [datePanelOpen, setDatePanelOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);

  useEffect(() => {
    if (!open) return;
    if (!query.trim()) {
      setResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const bounds = dateFilterToBounds(dateFilter);
        const res = await onSearch(query.trim(), {
          type: typeFilter || undefined,
          notebook_id: notebookFilter || undefined,
          ...bounds,
        });
        setResults(res);
      } finally {
        setLoading(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [open, query, typeFilter, notebookFilter, dateFilter, onSearch]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#0B1220]/75 pt-16 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#CBD5E1]/45 bg-white text-[#0F172A] shadow-2xl">
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-[#2A3F66] bg-[#14264A] px-4 py-3.5 text-white">
          {loading ? (
            <Loader2 className="h-5 w-5 animate-spin text-[#A9C0F5]" />
          ) : (
            <Search className="h-5 w-5 text-[#A9C0F5]" />
          )}
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Smart search your digital memory in natural language..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-[#A9C0F5]/60 focus:outline-none"
          />
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-[#A9C0F5] hover:bg-[#243B6B] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#CBD5E1]/25 bg-white px-4 py-2.5 text-xs">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as CaptureType | '')}
            className="rounded-lg border border-[#CBD5E1]/35 bg-white/80 px-2.5 py-1 text-[#0F172A] focus:outline-none"
          >
            <option value="">All Types</option>
            <option value="screenshot">Screenshots</option>
            <option value="highlight">Highlights</option>
            <option value="webpage">Webpages</option>
            <option value="note">Notes</option>
          </select>

          <select
            value={notebookFilter}
            onChange={(e) => setNotebookFilter(e.target.value)}
            className="rounded-lg border border-[#CBD5E1]/35 bg-white/80 px-2.5 py-1 text-[#0F172A] focus:outline-none"
          >
            <option value="">All Notebooks</option>
            {notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.name}
              </option>
            ))}
          </select>

          <DateFilterButton
           
            value={dateFilter}
            onChange={setDateFilter}
            onToggleExpand={() => setDatePanelOpen((v) => !v)}
          />
        </div>

        {datePanelOpen && (
          <DateFilterPanel value={dateFilter} onChange={setDateFilter} />
        )}

        {/* Results */}
        <div className="max-h-96 overflow-y-auto p-3">
          {!query.trim() ? (
            <div className="py-10 text-center text-xs text-[#64748B]">
              Try searching: &quot;integration by parts formula&quot; or &quot;Prisma dotenv config error&quot;
            </div>
          ) : results.length === 0 && !loading ? (
            <div className="py-10 text-center text-xs text-[#64748B]">
              No matching memories found.
            </div>
          ) : (
            <div className="space-y-2">
              {results.map((r) => (
                <button
                  key={r.capture.id}
                  onClick={() => {
                    onSelectCapture(r.capture as LocalCapture);
                    onClose();
                  }}
                  className="flex w-full flex-col gap-1 rounded-xl border border-[#CBD5E1]/25 bg-white/80 p-3 text-left transition hover:border-[#3B82F6] hover:bg-linear-to-br hover:from-[#EAF2FF] hover:to-[#D6E6FF]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#0F172A]">{r.capture.title}</span>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#14264A] px-1.5 py-0.5 font-semibold text-white">
                        <Sparkles className="h-2.5 w-2.5" />
                        {r.match_source}
                      </span>
                      <span className="font-semibold text-[#475569]">{Math.round(r.score * 100)}%</span>
                    </div>
                  </div>
                  {r.matched_snippet && (
                    <p className="line-clamp-2 text-xs text-[#475569]">{r.matched_snippet}</p>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

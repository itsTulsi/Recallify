'use client';

import { useEffect, useState } from 'react';
import type { CaptureType, Notebook, SearchResult } from '@recallify/shared';
import type { LocalCapture } from '@/lib/local-db';
import { Loader2, Search, Sparkles, X } from 'lucide-react';

interface SearchCommandModalProps {
  open: boolean;
  notebooks: Notebook[];
  onClose: () => void;
  onSearch: (query: string, filters: { type?: CaptureType; notebook_id?: string }) => Promise<SearchResult[]>;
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
        const res = await onSearch(query.trim(), {
          type: typeFilter || undefined,
          notebook_id: notebookFilter || undefined,
        });
        setResults(res);
      } finally {
        setLoading(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [open, query, typeFilter, notebookFilter, onSearch]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 pt-20 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#2a3454] bg-[#121624] shadow-2xl">
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-[#20273c] px-4 py-3.5">
          {loading ? (
            <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
          ) : (
            <Search className="h-5 w-5 text-indigo-400" />
          )}
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask your digital memory in natural language..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-white/5 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filter bar */}
        <div className="flex items-center gap-2 border-b border-[#1d2336] bg-[#0e121e] px-4 py-2 text-xs">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as CaptureType | '')}
            className="rounded-lg border border-[#252d44] bg-[#161b2d] px-2.5 py-1 text-slate-300 focus:outline-none"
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
            className="rounded-lg border border-[#252d44] bg-[#161b2d] px-2.5 py-1 text-slate-300 focus:outline-none"
          >
            <option value="">All Notebooks</option>
            {notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.name}
              </option>
            ))}
          </select>
        </div>

        {/* Results */}
        <div className="max-h-96 overflow-y-auto p-3">
          {!query.trim() ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Try searching: &quot;that architecture diagram with Kafka&quot; or &quot;Postgres vector indexing notes&quot;
            </div>
          ) : results.length === 0 && !loading ? (
            <div className="py-10 text-center text-xs text-slate-500">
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
                  className="flex w-full flex-col gap-1 rounded-xl border border-transparent bg-[#161c2e] p-3 text-left transition hover:border-indigo-500/50 hover:bg-[#1b2238]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-white">{r.capture.title}</span>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <span className="inline-flex items-center gap-1 rounded bg-indigo-500/20 px-1.5 py-0.5 text-indigo-300">
                        <Sparkles className="h-2.5 w-2.5" />
                        {r.match_source}
                      </span>
                      <span className="text-slate-400">{Math.round(r.score * 100)}%</span>
                    </div>
                  </div>
                  {r.matched_snippet && (
                    <p className="line-clamp-2 text-xs text-slate-400">{r.matched_snippet}</p>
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

'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Command } from 'cmdk';
import type { CaptureType, Notebook, SearchResult } from '@recallify/shared';
import type { LocalCapture } from '@/lib/local-db';
import {
  Brain,
  Camera,
  FileText,
  FileUp,
  Folder,
  GraduationCap,
  Image as ImageIcon,
  Loader2,
  MessageSquareText,
  Mic,
  Moon,
  Search,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';

interface SearchCommandModalProps {
  open: boolean;
  notebooks: Notebook[];
  onClose: () => void;
  onSearch: (
    query: string,
    filters: { type?: CaptureType; notebook_id?: string; from_date?: string; to_date?: string }
  ) => Promise<SearchResult[]>;
  onSelectCapture: (capture: LocalCapture) => void;
  onOpenComposer: (type?: CaptureType) => void;
  onOpenVoice: () => void;
  onToggleDarkMode: () => void;
}

export function SearchCommandModal({
  open,
  notebooks,
  onClose,
  onSearch,
  onSelectCapture,
  onOpenComposer,
  onOpenVoice,
  onToggleDarkMode,
}: SearchCommandModalProps) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      return;
    }
    if (!query.trim()) {
      setResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await onSearch(query.trim(), {});
        setResults(res);
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [open, query, onSearch]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filteredNotebooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notebooks;
    return notebooks.filter((n) => n.name.toLowerCase().includes(q));
  }, [notebooks, query]);

  if (!open) return null;

  const q = query.trim();

  function runAndClose(fn: () => void) {
    onClose();
    fn();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#0B1220]/75 p-4 pt-16 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <Command
        shouldFilter={false}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-line bg-white text-ink shadow-2xl"
      >
        {/* Command Input */}
        <div className="flex items-center gap-3 border-b border-white/15 bg-navy px-4 py-3 text-white">
          {loading ? (
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-sky-300" />
          ) : (
            <Search className="h-5 w-5 shrink-0 text-sky-300" />
          )}
          <Command.Input
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder="Search memories, ask AI, create a note, or switch notebook..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-300/75 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <Command.List className="max-h-[420px] overflow-y-auto p-2.5 text-sm">
          {/* Ask AI direct shortcut */}
          {q && (
            <Command.Group heading="Ask Recallify AI" className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
              <Command.Item
                value={`ask-ai-${q}`}
                onSelect={() => runAndClose(() => router.push(`/ask?q=${encodeURIComponent(q)}`))}
                className="mt-1 flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-ink aria-selected:bg-accent-soft"
              >
                <span className="flex items-center gap-2.5 font-semibold text-navy">
                  <MessageSquareText className="h-4 w-4 text-accent" />
                  <span>Ask your memories: &ldquo;{q}&rdquo;</span>
                </span>
                <span className="rounded-md bg-navy px-2 py-0.5 text-[10px] font-semibold text-white">
                  AI Chat
                </span>
              </Command.Item>
            </Command.Group>
          )}

          {/* Search Matches */}
          {results.length > 0 && (
            <Command.Group heading="Matching Memories" className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
              <div className="mt-1 space-y-1">
                {results.map((r) => (
                  <Command.Item
                    key={r.capture.id}
                    value={`mem-${r.capture.id}`}
                    onSelect={() => runAndClose(() => onSelectCapture(r.capture as LocalCapture))}
                    className="flex cursor-pointer flex-col gap-1 rounded-xl border border-transparent px-3 py-2.5 aria-selected:border-accent/40 aria-selected:bg-accent-soft"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink">{r.capture.title}</span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-navy px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        <Sparkles className="h-2.5 w-2.5" />
                        {Math.round(r.score * 100)}%
                      </span>
                    </div>
                    {r.matched_snippet && (
                      <p className="line-clamp-1 text-xs text-muted">{r.matched_snippet}</p>
                    )}
                  </Command.Item>
                ))}
              </div>
            </Command.Group>
          )}

          {/* Create Actions */}
          <Command.Group heading="Create" className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
              <Command.Item
                value="create-quick-note"
                onSelect={() => runAndClose(() => onOpenComposer('note'))}
                className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
              >
                <FileText className="h-4 w-4 text-accent" />
                New Quick Note
              </Command.Item>
              <Command.Item
                value="create-screenshot"
                onSelect={() => runAndClose(() => onOpenComposer('screenshot'))}
                className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
              >
                <Camera className="h-4 w-4 text-accent" />
                Capture Screenshot / PDF
              </Command.Item>
              <Command.Item
                value="create-voice-note"
                onSelect={() => runAndClose(onOpenVoice)}
                className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
              >
                <Mic className="h-4 w-4 text-accent" />
                Voice Capture (Live Waveform)
              </Command.Item>
              <Command.Item
                value="toggle-dark-mode"
                onSelect={() => runAndClose(onToggleDarkMode)}
                className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
              >
                <Moon className="h-4 w-4 text-accent" />
                Toggle Light / Dark Theme
              </Command.Item>
            </div>
          </Command.Group>

          {/* Notebooks */}
          {filteredNotebooks.length > 0 && (
            <Command.Group heading="Switch Notebook" className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
              <div className="mt-1 grid grid-cols-2 gap-1">
                {filteredNotebooks.slice(0, 8).map((nb) => (
                  <Command.Item
                    key={nb.id}
                    value={`nb-${nb.name}`}
                    onSelect={() =>
                      runAndClose(() => router.push(`/?notebook=${encodeURIComponent(nb.id)}`))
                    }
                    className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
                  >
                    <Folder className="h-4 w-4 shrink-0" style={{ color: nb.color, fill: nb.color }} />
                    <span className="truncate">{nb.name}</span>
                  </Command.Item>
                ))}
              </div>
            </Command.Group>
          )}

          {/* Navigate Views */}
          <Command.Group heading="Go To" className="px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            <div className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-3">
              <Command.Item
                value="nav-gallery"
                onSelect={() => runAndClose(() => router.push('/gallery'))}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
              >
                <ImageIcon className="h-4 w-4 text-accent" />
                Masonry Gallery
              </Command.Item>
              <Command.Item
                value="nav-ask"
                onSelect={() => runAndClose(() => router.push('/ask'))}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
              >
                <MessageSquareText className="h-4 w-4 text-accent" />
                Ask Memories
              </Command.Item>
              <Command.Item
                value="nav-revise"
                onSelect={() => runAndClose(() => router.push('/revise'))}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
              >
                <Brain className="h-4 w-4 text-accent" />
                Revise Today
              </Command.Item>
              <Command.Item
                value="nav-exam"
                onSelect={() => runAndClose(() => router.push('/exam'))}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
              >
                <GraduationCap className="h-4 w-4 text-accent" />
                Exam Mode
              </Command.Item>
              <Command.Item
                value="nav-share"
                onSelect={() => runAndClose(() => router.push('/share'))}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
              >
                <Smartphone className="h-4 w-4 text-accent" />
                Phone &amp; Share
              </Command.Item>
              <Command.Item
                value="nav-settings"
                onSelect={() => runAndClose(() => router.push('/settings'))}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-ink aria-selected:bg-accent-soft"
              >
                <FileUp className="h-4 w-4 text-accent" />
                Settings
              </Command.Item>
            </div>
          </Command.Group>
        </Command.List>
      </Command>
    </div>
  );
}

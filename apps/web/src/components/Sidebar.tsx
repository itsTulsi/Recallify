'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { CaptureType } from '@recallify/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  BookOpen,
  Brain,
  Camera,
  Check,
  ChevronDown,
  FileText,
  Folder,
  Globe,
  GraduationCap,
  Highlighter,
  Image as ImageIcon,
  Layers,
  MessageSquareText,
  Mic,
  Plus,
  ScanLine,
  Share2,
  Smartphone,
  Tag,
  Trash2,
  X,
} from 'lucide-react';

type IconType = React.ComponentType<{ className?: string; strokeWidth?: number }>;

const LIBRARY: Array<{ key: CaptureType | 'all'; label: string; icon: IconType }> = [
  { key: 'all', label: 'All Memories', icon: Layers },
  { key: 'note', label: 'Quick Notes', icon: FileText },
  { key: 'screenshot', label: 'Screenshots', icon: Camera },
  { key: 'highlight', label: 'Highlights', icon: Highlighter },
  { key: 'webpage', label: 'Webpages', icon: Globe },
];

const CAPTURE_MENU: Array<{ type: CaptureType; label: string; hint: string; icon: IconType }> = [
  { type: 'note', label: 'Quick note', hint: 'Write or paste text', icon: FileText },
  { type: 'screenshot', label: 'Screenshot', hint: 'Upload, paste or grab a region', icon: Camera },
  { type: 'highlight', label: 'Highlight', hint: 'Save a passage you marked', icon: Highlighter },
  { type: 'webpage', label: 'Webpage', hint: 'Save an article from a link', icon: Globe },
];

const MAX_TAGS = 8;

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const {
    captures,
    notebooks,
    notebookColors,
    countsByType,
    countsByNotebook,
    topConcepts,
    dueFlashcardsCount,
    activeCaptureId,
    openComposer,
    openVoice,
    createNotebook,
    deleteNotebook,
    shareNotebook,
    saveCapture,
  } = useWorkspace();

  const [menuOpen, setMenuOpen] = useState(false);
  const [creatingNb, setCreatingNb] = useState(false);
  const [nbName, setNbName] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [tagName, setTagName] = useState('');
  const [shareToast, setShareToast] = useState<string | null>(null);

  const onWorkspace = pathname === '/';
  const typeParam = params.get('type') ?? 'all';
  const notebookParam = params.get('notebook');
  const tagParam = params.get('tag');

  const activeCapture = onWorkspace ? captures.find((c) => c.id === activeCaptureId) ?? null : null;

  function typeActive(key: string) {
    return onWorkspace && !notebookParam && !tagParam && typeParam === key;
  }

  async function submitNotebook(e: React.FormEvent) {
    e.preventDefault();
    const name = nbName.trim();
    if (!name) return;
    await createNotebook(name);
    setNbName('');
    setCreatingNb(false);
  }

  async function submitTag(e: React.FormEvent) {
    e.preventDefault();
    const tag = tagName.trim();
    if (!tag || !activeCapture) return;
    if (!activeCapture.key_concepts.includes(tag)) {
      await saveCapture(activeCapture.id, { key_concepts: [...activeCapture.key_concepts, tag] });
    }
    setTagName('');
    setAddingTag(false);
  }

  const itemBase =
    'group flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-[15px] transition';
  const itemOn = 'bg-side-hi font-semibold text-white';
  const itemOff = 'text-slate-300 hover:bg-white/5 hover:text-white';

  return (
    <aside className="flex h-full w-[264px] shrink-0 flex-col bg-side text-slate-200">
      {/* Brand */}
      <Link
        href="/"
        onClick={onNavigate}
        className="flex h-[72px] shrink-0 items-center gap-3 border-b border-white/10 px-5"
      >
        <BookOpen className="h-8 w-8 text-white" strokeWidth={1.6} />
        <span className="leading-tight">
          <span className="block text-[22px] font-bold tracking-tight text-white">Recallify</span>
          <span className="block text-xs text-slate-400">Your Visual Knowledge OS</span>
        </span>
      </Link>

      {/* Capture menu */}
      <div className="relative px-4 pt-5">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          className="flex h-11 w-full items-center gap-3 rounded-xl bg-white px-3.5 text-[15px] font-semibold text-ink shadow-sm transition hover:bg-slate-100"
        >
          <ScanLine className="h-5 w-5" />
          <span className="flex-1 text-left">Capture Memory</span>
          <ChevronDown className={`h-4 w-4 transition ${menuOpen ? 'rotate-180' : ''}`} />
        </button>

        {menuOpen && (
          <>
            <button
              type="button"
              aria-label="Close menu"
              className="fixed inset-0 z-30 cursor-default"
              onClick={() => setMenuOpen(false)}
            />
            <div className="absolute inset-x-4 top-[calc(100%-2px)] z-40 mt-1 overflow-hidden rounded-xl border border-line bg-white p-1.5 text-ink shadow-xl">
              {CAPTURE_MENU.map(({ type, label, hint, icon: Icon }) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate?.();
                    openComposer(type);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition hover:bg-accent-soft"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-chip text-accent">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="leading-tight">
                    <span className="block text-sm font-semibold">{label}</span>
                    <span className="block text-xs text-muted">{hint}</span>
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onNavigate?.();
                  openVoice();
                }}
                className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition hover:bg-accent-soft"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-chip text-accent">
                  <Mic className="h-4 w-4" />
                </span>
                <span className="leading-tight">
                  <span className="block text-sm font-semibold">Voice note</span>
                  <span className="block text-xs text-muted">Speak with live waveform</span>
                </span>
              </button>
            </div>
          </>
        )}
      </div>

      <nav className="on-navy flex-1 space-y-7 overflow-y-auto px-3 py-5">
        {/* Library */}
        <div className="space-y-1">
          {LIBRARY.map(({ key, label, icon: Icon }) => {
            const active = typeActive(key);
            return (
              <Link
                key={key}
                href={key === 'all' ? '/' : `/?type=${key}`}
                onClick={onNavigate}
                className={`${itemBase} ${active ? itemOn : itemOff}`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-5 w-5 shrink-0" strokeWidth={1.8} />
                  {label}
                </span>
                <span className={`text-[15px] ${active ? 'text-white' : 'text-slate-400'}`}>
                  {countsByType[key] ?? 0}
                </span>
              </Link>
            );
          })}
          <Link
            href="/gallery"
            onClick={onNavigate}
            className={`${itemBase} ${pathname === '/gallery' ? itemOn : itemOff}`}
          >
            <span className="flex items-center gap-3">
              <ImageIcon className="h-5 w-5 shrink-0" strokeWidth={1.8} />
              Gallery
            </span>
          </Link>
          <Link
            href="/ask"
            onClick={onNavigate}
            className={`${itemBase} ${pathname === '/ask' ? itemOn : itemOff}`}
          >
            <span className="flex items-center gap-3">
              <MessageSquareText className="h-5 w-5 shrink-0" strokeWidth={1.8} />
              Ask Memories
            </span>
          </Link>
          <Link
            href="/revise"
            onClick={onNavigate}
            className={`${itemBase} ${pathname === '/revise' ? itemOn : itemOff}`}
          >
            <span className="flex items-center gap-3">
              <Brain className="h-5 w-5 shrink-0" strokeWidth={1.8} />
              Revise Today
            </span>
            {dueFlashcardsCount > 0 && (
              <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-white">
                {dueFlashcardsCount}
              </span>
            )}
          </Link>
          <Link
            href="/exam"
            onClick={onNavigate}
            className={`${itemBase} ${pathname === '/exam' ? itemOn : itemOff}`}
          >
            <span className="flex items-center gap-3">
              <GraduationCap className="h-5 w-5 shrink-0" strokeWidth={1.8} />
              Exam Mode
            </span>
          </Link>
          <Link
            href="/share"
            onClick={onNavigate}
            className={`${itemBase} ${pathname === '/share' ? itemOn : itemOff}`}
          >
            <span className="flex items-center gap-3">
              <Smartphone className="h-5 w-5 shrink-0" strokeWidth={1.8} />
              Phone &amp; Share
            </span>
          </Link>
        </div>

        {/* Notebooks */}
        <div>
          <SectionTitle
            label="Notebooks"
            action={
              <button
                type="button"
                onClick={() => setCreatingNb((v) => !v)}
                title="New notebook"
                className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                {creatingNb ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              </button>
            }
          />

          {creatingNb && (
            <form onSubmit={submitNotebook} className="mb-2 flex items-center gap-1.5 px-1">
              <input
                autoFocus
                value={nbName}
                onChange={(e) => setNbName(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setCreatingNb(false)}
                placeholder="Notebook name"
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white placeholder:text-slate-500 focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                title="Create notebook"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white hover:brightness-110"
              >
                <Check className="h-4 w-4" />
              </button>
            </form>
          )}

          <div className="space-y-0.5">
            {shareToast && (
              <div className="mb-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white">
                {shareToast}
              </div>
            )}
            {notebooks.length === 0 && !creatingNb && (
              <p className="px-3 py-2 text-sm text-slate-500">No notebooks yet.</p>
            )}
            {notebooks.map((nb) => {
              const active = onWorkspace && notebookParam === nb.id;
              return (
                <div key={nb.id} className="group/nb relative">
                  <Link
                    href={`/?notebook=${encodeURIComponent(nb.id)}`}
                    onClick={onNavigate}
                    className={`${itemBase} py-2 ${active ? itemOn : itemOff}`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Folder
                        className="h-5 w-5 shrink-0"
                        style={{ color: notebookColors[nb.id], fill: notebookColors[nb.id] }}
                        strokeWidth={1.5}
                      />
                      <span className="truncate">{nb.name}</span>
                    </span>
                    <span className="text-[15px] text-slate-400 transition group-hover/nb:opacity-0">
                      {countsByNotebook[nb.id] ?? 0}
                    </span>
                  </Link>
                  <button
                    type="button"
                    title={nb.is_public ? `Copy public link (${nb.name})` : `Share ${nb.name} with classmates`}
                    onClick={async () => {
                      const path = await shareNotebook(nb.id, true);
                      if (path && typeof window !== 'undefined') {
                        const full = `${window.location.origin}${path}`;
                        await navigator.clipboard?.writeText(full).catch(() => undefined);
                        setShareToast(`Copied share link for ${nb.name}!`);
                        setTimeout(() => setShareToast(null), 2600);
                      }
                    }}
                    className={`absolute right-8 top-1/2 hidden -translate-y-1/2 rounded-md p-1 transition hover:bg-white/10 group-hover/nb:block ${
                      nb.is_public ? 'text-emerald-300' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title={`Delete ${nb.name}`}
                    onClick={() => {
                      if (window.confirm(`Delete the notebook "${nb.name}"? Its memories are kept.`)) {
                        void deleteNotebook(nb.id);
                      }
                    }}
                    className="absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:bg-white/10 hover:text-rose-300 group-hover/nb:block"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Tags */}
        <div>
          <SectionTitle label="Tags" />
          <div className="flex flex-col items-start gap-2 px-1">
            {topConcepts.slice(0, MAX_TAGS).map((tag) => {
              const active = onWorkspace && tagParam === tag;
              return (
                <Link
                  key={tag}
                  href={`/?tag=${encodeURIComponent(tag)}`}
                  onClick={onNavigate}
                  className={`inline-flex max-w-full items-center gap-2 rounded-xl border px-3 py-1.5 text-sm transition ${
                    active
                      ? 'border-accent bg-accent/20 text-white'
                      : 'border-white/20 text-slate-200 hover:border-white/40 hover:bg-white/5'
                  }`}
                >
                  <Tag className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                  <span className="truncate">{tag}</span>
                </Link>
              );
            })}

            {addingTag ? (
              <form onSubmit={submitTag} className="flex w-full items-center gap-1.5">
                <input
                  autoFocus
                  value={tagName}
                  onChange={(e) => setTagName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Escape' && setAddingTag(false)}
                  placeholder="New tag"
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white placeholder:text-slate-500 focus:border-accent focus:outline-none"
                />
                <button
                  type="submit"
                  title="Add tag"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white hover:brightness-110"
                >
                  <Check className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                disabled={!activeCapture}
                onClick={() => setAddingTag(true)}
                title={activeCapture ? `Add a tag to "${activeCapture.title}"` : 'Open a memory to tag it'}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-3 py-1.5 text-sm text-slate-200 transition hover:border-white/40 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Plus className="h-4 w-4" />
                Add tag
              </button>
            )}
          </div>
        </div>
      </nav>
    </aside>
  );
}

function SectionTitle({ label, action }: { label: string; action?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center gap-3 px-3 text-[13px] font-medium uppercase tracking-wide text-slate-300">
      <span className="h-px w-4 bg-white/15" />
      <span>{label}</span>
      <span className="h-px flex-1 bg-white/15" />
      {action}
    </div>
  );
}

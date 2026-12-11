'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { AIHealthStatus, CaptureType, Notebook } from '@recallify/shared';
import {
  BookOpen,
  Camera,
  FileText,
  FolderPlus,
  Globe,
  Highlighter,
  Layers,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';

interface SidebarProps {
  notebooks: Notebook[];
  selectedType: CaptureType | 'all';
  selectedNotebookId: string | null;
  countsByType: Record<string, number>;
  countsByNotebook: Record<string, number>;
  isOnline: boolean;
  aiHealth: AIHealthStatus | null;
  pendingSyncCount: number;
  userEmail: string | null;
  onSelectType: (type: CaptureType | 'all') => void;
  onSelectNotebook: (id: string | null) => void;
  onCreateNotebook: (name: string) => Promise<void>;
  onDeleteNotebook: (id: string) => Promise<void>;
  onOpenComposer: () => void;
  onOpenAuth: () => void;
}

const TYPE_ITEMS: Array<{ key: CaptureType | 'all'; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'all', label: 'All Memories', icon: Layers },
  { key: 'screenshot', label: 'Screenshots', icon: Camera },
  { key: 'highlight', label: 'Highlights', icon: Highlighter },
  { key: 'webpage', label: 'Webpages', icon: Globe },
  { key: 'note', label: 'Quick Notes', icon: FileText },
];

export function Sidebar({
  notebooks,
  selectedType,
  selectedNotebookId,
  countsByType,
  countsByNotebook,
  isOnline,
  aiHealth,
  pendingSyncCount,
  userEmail,
  onSelectType,
  onSelectNotebook,
  onCreateNotebook,
  onDeleteNotebook,
  onOpenComposer,
  onOpenAuth,
}: SidebarProps) {
  const [creatingNb, setCreatingNb] = useState(false);
  const [newNbName, setNewNbName] = useState('');

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newNbName.trim()) return;
    await onCreateNotebook(newNbName.trim());
    setNewNbName('');
    setCreatingNb(false);
  }

  const aiLabel = !isOnline
    ? aiHealth?.ollamaReachable
      ? 'Offline · Local Ollama'
      : 'Offline · Fallback OCR'
    : aiHealth?.cloudConfigured
      ? 'Online · Cloud Multimodal'
      : aiHealth?.ollamaReachable
        ? 'Local · Ollama Active'
        : 'Local Fallback Mode';

  return (
    <aside className="flex h-screen w-68 shrink-0 flex-col border-r border-[#22293f] bg-[#0f1320] px-3 py-4">
      {/* Brand */}
      <div className="mb-4 flex items-center justify-between px-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600/20 text-indigo-400 ring-1 ring-indigo-500/40">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-white">Recallify</h1>
            <p className="text-[11px] text-slate-400">Personal Digital Memory</p>
          </div>
        </div>
      </div>

      {/* Primary Capture CTA */}
      <button
        onClick={onOpenComposer}
        className="mb-5 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-950/50 transition hover:bg-indigo-500"
      >
        <Plus className="h-4 w-4" />
        Capture Memory
      </button>

      {/* Type Filters */}
      <div className="mb-5 space-y-1">
        <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Library
        </div>
        {TYPE_ITEMS.map(({ key, label, icon: Icon }) => {
          const active = selectedType === key && !selectedNotebookId;
          const count = countsByType[key] ?? 0;
          return (
            <button
              key={key}
              onClick={() => {
                onSelectType(key);
                onSelectNotebook(null);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition ${
                active
                  ? 'bg-indigo-600/15 font-medium text-indigo-300 ring-1 ring-indigo-500/30'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 opacity-80" />
                {label}
              </span>
              <span className="text-xs text-slate-500">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Notebooks */}
      <div className="flex-1 overflow-y-auto pr-1">
        <div className="mb-1.5 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Notebooks
          </span>
          <button
            onClick={() => setCreatingNb((v) => !v)}
            title="New Notebook"
            className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
        </div>

        {creatingNb && (
          <form onSubmit={handleCreateSubmit} className="mb-2 px-1">
            <input
              autoFocus
              value={newNbName}
              onChange={(e) => setNewNbName(e.target.value)}
              placeholder="Notebook name..."
              className="w-full rounded-lg border border-[#2d3654] bg-[#161c2e] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </form>
        )}

        <div className="space-y-0.5">
          {notebooks.map((nb) => {
            const active = selectedNotebookId === nb.id;
            const count = countsByNotebook[nb.id] ?? 0;
            return (
              <div
                key={nb.id}
                className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm transition ${
                  active
                    ? 'bg-indigo-600/15 font-medium text-indigo-300 ring-1 ring-indigo-500/30'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <button
                  onClick={() => {
                    onSelectNotebook(nb.id);
                    onSelectType('all');
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: nb.color }}
                  />
                  <BookOpen className="hidden h-3.5 w-3.5 shrink-0 opacity-60" />
                  <span className="truncate">{nb.name}</span>
                  {nb.is_ai_generated && (
                    <span title="AI-created notebook" className="shrink-0">
                      <Sparkles className="h-3 w-3 text-indigo-400/70" />
                    </span>
                  )}
                </button>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-slate-500">{count}</span>
                  <button
                    onClick={() => onDeleteNotebook(nb.id)}
                    title="Delete notebook"
                    className="hidden rounded p-0.5 text-slate-500 hover:text-rose-400 group-hover:block"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Status & Settings */}
      <div className="mt-3 space-y-2 border-t border-[#22293f] pt-3">
        <div className="flex items-center justify-between rounded-lg bg-[#161b2d] px-2.5 py-2 text-xs">
          <span className="flex items-center gap-2 text-slate-300">
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span className="truncate">{aiLabel}</span>
          </span>
          {pendingSyncCount > 0 && (
            <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              {pendingSyncCount} queued
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            onClick={onOpenAuth}
            className="flex-1 truncate rounded-lg border border-[#252d44] bg-[#141929] px-2.5 py-1.5 text-left text-xs text-slate-300 hover:border-indigo-500/50 hover:text-white"
          >
            {userEmail ? userEmail : 'Local Workspace (Sign in)'}
          </button>
          <Link
            href="/settings"
            className="rounded-lg border border-[#252d44] bg-[#141929] p-1.5 text-slate-400 hover:border-indigo-500/50 hover:text-white"
            title="AI & Sync Settings"
          >
            <Settings className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </aside>
  );
}

'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { AskMemorySource } from '@recallify/shared';
import { RichMarkdown } from '@/components/RichMarkdown';
import { useWorkspace } from '@/context/WorkspaceContext';
import { TYPE_META } from '@/lib/capture-ui';
import {
  ArrowRight,
  ExternalLink,
  Loader2,
  MessageSquareText,
  Send,
  Sparkles,
} from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: AskMemorySource[];
  followUps?: string[];
}

const STARTER_PROMPTS = [
  'Summarize the key concepts from my recent captures',
  'What formulas or equations have I saved so far?',
  'Did I save any error messages and how do I fix them?',
  'Quiz me on my most recent screenshot or note',
];

export default function AskMemoriesPage() {
  const { captures, askMemories, openComposer } = useWorkspace();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitQuestion(text: string) {
    const question = text.trim();
    if (!question || loading) return;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: question,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const history = nextMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const reply = await askMemories(question, history);
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: reply.answer,
          sources: reply.sources,
          followUps: reply.followUps,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to query memories.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden px-4 py-5 md:px-8">
      <div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-sm">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-chip text-accent">
              <MessageSquareText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-ink">Ask Your Memories</h1>
              <p className="text-xs text-muted">
                Grounded answers from your {captures.length} saved{' '}
                {captures.length === 1 ? 'memory' : 'memories'} with source links.
              </p>
            </div>
          </div>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setError(null);
              }}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-muted transition hover:border-accent hover:text-ink"
            >
              New chat
            </button>
          )}
        </div>

        {/* Conversation Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6">
          {captures.length === 0 ? (
            <div className="mx-auto max-w-md py-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-chip text-accent">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="text-base font-bold text-ink">Save a memory first</h2>
              <p className="mt-1.5 text-sm text-muted">
                Add at least one screenshot, note, or PDF so Recallify can answer questions directly from your knowledge base.
              </p>
              <button
                type="button"
                onClick={() => openComposer('screenshot')}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy-hi"
              >
                Capture a memory
              </button>
            </div>
          ) : messages.length === 0 ? (
            <div className="space-y-6 py-6">
              <div className="text-center">
                <h2 className="text-xl font-bold text-ink">What do you want to recall?</h2>
                <p className="mt-1 text-sm text-muted">
                  Ask about any formula, concept, lecture note, or bug you captured.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submitQuestion(q)}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-canvas px-4 py-3.5 text-left text-sm font-medium text-ink transition hover:border-accent hover:bg-accent-soft/40"
                  >
                    <span>{q}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-accent" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-2 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={
                    msg.role === 'user'
                      ? 'max-w-[85%] rounded-2xl bg-navy px-4 py-3 text-sm font-medium text-white shadow-xs'
                      : 'w-full rounded-2xl border border-line bg-canvas/70 px-5 py-4 text-sm text-ink'
                  }
                >
                  {msg.role === 'user' ? (
                    msg.content
                  ) : (
                    <RichMarkdown content={msg.content} />
                  )}
                </div>

                {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                  <div className="w-full space-y-2 pt-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Sources from your memories
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {msg.sources.map((src) => {
                        const MetaIcon = TYPE_META[src.type].icon;
                        return (
                          <Link
                            key={src.id}
                            href={`/?capture=${encodeURIComponent(src.id)}`}
                            className="group flex items-start justify-between gap-2.5 rounded-xl border border-line bg-white p-3 transition hover:border-accent"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-navy group-hover:text-accent">
                                <MetaIcon className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{src.title}</span>
                              </div>
                              {src.snippet && (
                                <p className="mt-1 line-clamp-2 text-xs text-muted">{src.snippet}</p>
                              )}
                            </div>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted group-hover:text-accent" />
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}

                {msg.role === 'assistant' && msg.followUps && msg.followUps.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {msg.followUps.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => submitQuestion(f)}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-navy transition hover:border-accent hover:bg-accent-soft"
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="inline-flex items-center gap-2 rounded-2xl border border-line bg-canvas px-4 py-3 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              Searching your saved memories…
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(input);
          }}
          className="border-t border-line bg-white p-4"
        >
          <div className="flex items-center gap-2 rounded-2xl border border-slate-300 bg-canvas px-3 py-2 focus-within:border-accent focus-within:bg-white">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={captures.length === 0 || loading}
              placeholder={
                captures.length === 0
                  ? 'Save a note or screenshot first to chat with it...'
                  : 'Ask anything across your notes, screenshots, and PDFs...'
              }
              className="min-w-0 flex-1 bg-transparent px-1 text-sm text-ink placeholder:text-muted focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading || captures.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-navy px-4 text-xs font-semibold text-white transition hover:bg-navy-hi disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Ask
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import {
  InteractiveFlashcardsCard,
  InteractiveFormulaCard,
  InteractiveQuizCard,
  InteractiveSourcesRow,
  type GenerativeFlashcardsPayload,
  type GenerativeFormulaPayload,
  type GenerativeQuizPayload,
  type GenerativeSourcesPayload,
} from '@/components/GenerativeStudyCards';
import { RichMarkdown } from '@/components/RichMarkdown';
import { useWorkspace } from '@/context/WorkspaceContext';
import { searchLocalCaptures } from '@/lib/local-db';
import { loadClientAISettings } from '@/lib/settings';
import {
  ArrowRight,
  Loader2,
  MessageSquareText,
  Send,
  Sparkles,
} from 'lucide-react';

const STARTER_PROMPTS = [
  'Revise my saved notes with interactive flashcards',
  'Quiz me on what I captured recently',
  'Show me the key formulas as formula cards',
  'Did I save any error messages and how do I fix them?',
];

export default function AskMemoriesPage() {
  const searchParams = useSearchParams();
  const initialQueryParam = searchParams.get('q')?.trim() ?? '';

  const { captures, accessToken, openComposer } = useWorkspace();
  const [input, setInput] = useState('');
  const autoSentRef = useRef<string | null>(null);

  const capturesRef = useRef(captures);
  capturesRef.current = captures;
  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/ask/chat',
        prepareSendMessagesRequest: async ({ messages, id, body }) => {
          const lastUser = [...messages].reverse().find((m) => m.role === 'user');
          const queryText = (lastUser?.parts ?? [])
            .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
            .map((p) => p.text)
            .join(' ')
            .trim();

          let localContexts: Array<{
            id: string;
            title: string;
            type: string;
            summary: string | null;
            visual_explanation: string | null;
            extracted_text: string | null;
            raw_content: string | null;
            key_concepts: string[];
            captured_at: string;
            score: number;
          }> = [];

          if (!tokenRef.current) {
            const hits = queryText ? await searchLocalCaptures(queryText, null, { limit: 6 }) : [];
            const chosen =
              hits.length > 0
                ? hits.map((h) => ({ c: h.capture, score: h.score }))
                : capturesRef.current.slice(0, 6).map((c) => ({ c, score: 0.4 }));
            localContexts = chosen.map(({ c, score }) => ({
              id: c.id,
              title: c.title,
              type: c.type,
              summary: c.summary,
              visual_explanation: c.visual_explanation,
              extracted_text: c.extracted_text,
              raw_content: c.raw_content,
              key_concepts: c.key_concepts,
              captured_at: c.captured_at,
              score,
            }));
          }

          return {
            headers: tokenRef.current ? { Authorization: `Bearer ${tokenRef.current}` } : undefined,
            body: {
              ...(body ?? {}),
              id,
              messages,
              localContexts,
              ai_settings: loadClientAISettings(),
            },
          };
        },
      }),
    []
  );

  const { messages, sendMessage, setMessages, status, error, clearError } = useChat({ transport });
  const busy = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    if (
      initialQueryParam &&
      autoSentRef.current !== initialQueryParam &&
      captures.length > 0 &&
      !busy
    ) {
      autoSentRef.current = initialQueryParam;
      void sendMessage({ text: initialQueryParam });
    }
  }, [initialQueryParam, captures.length, busy, sendMessage]);

  async function handleSubmit(textToSend: string) {
    const clean = textToSend.trim();
    if (!clean || busy) return;
    setInput('');
    clearError();
    await sendMessage({ text: clean });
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
                Interactive AI answers (flip cards, quizzes, formulas &amp; source links) across{' '}
                {captures.length} {captures.length === 1 ? 'memory' : 'memories'}.
              </p>
            </div>
          </div>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                clearError();
              }}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-muted transition hover:border-accent hover:text-ink"
            >
              New chat
            </button>
          )}
        </div>

        {/* Thread Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6">
          {captures.length === 0 ? (
            <div className="mx-auto max-w-md py-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-chip text-accent">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="text-base font-bold text-ink">Save a memory first</h2>
              <p className="mt-1.5 text-sm text-muted">
                Add at least one screenshot, note, or PDF so Recallify can answer with interactive study cards.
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
                <h2 className="text-xl font-bold text-ink">What do you want to study or recall?</h2>
                <p className="mt-1 text-sm text-muted">
                  Try asking to revise a topic, test yourself with a quiz, or inspect a formula card.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void handleSubmit(q)}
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
                      : 'w-full space-y-2 rounded-2xl border border-line bg-canvas/70 px-5 py-4 text-sm text-ink'
                  }
                >
                  {(msg.parts ?? []).map((part, pIdx) => {
                    if (part.type === 'text') {
                      if (!part.text.trim()) return null;
                      return msg.role === 'user' ? (
                        <span key={pIdx}>{part.text}</span>
                      ) : (
                        <RichMarkdown key={pIdx} content={part.text} />
                      );
                    }

                    if (part.type === 'tool-showFlashcards') {
                      if (part.state === 'output-available') {
                        return (
                          <InteractiveFlashcardsCard
                            key={pIdx}
                            data={part.output as GenerativeFlashcardsPayload}
                          />
                        );
                      }
                      return (
                        <ToolLoadingPill key={pIdx} label="Building interactive flashcards…" />
                      );
                    }

                    if (part.type === 'tool-showQuiz') {
                      if (part.state === 'output-available') {
                        return (
                          <InteractiveQuizCard
                            key={pIdx}
                            data={part.output as GenerativeQuizPayload}
                          />
                        );
                      }
                      return <ToolLoadingPill key={pIdx} label="Preparing quiz card…" />;
                    }

                    if (part.type === 'tool-showFormulaCard') {
                      if (part.state === 'output-available') {
                        return (
                          <InteractiveFormulaCard
                            key={pIdx}
                            data={part.output as GenerativeFormulaPayload}
                          />
                        );
                      }
                      return <ToolLoadingPill key={pIdx} label="Formatting formula card…" />;
                    }

                    if (part.type === 'tool-showSources') {
                      if (part.state === 'output-available') {
                        return (
                          <InteractiveSourcesRow
                            key={pIdx}
                            data={part.output as GenerativeSourcesPayload}
                          />
                        );
                      }
                      return null;
                    }

                    return null;
                  })}
                </div>
              </div>
            ))
          )}

          {busy && (
            <div className="inline-flex items-center gap-2 rounded-2xl border border-line bg-canvas px-4 py-2.5 text-xs font-medium text-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              Thinking across your saved memories…
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
              {error.message || 'Unable to reach AI chat.'}
            </div>
          )}
        </div>

        {/* Prompt Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit(input);
          }}
          className="border-t border-line bg-white p-4"
        >
          <div className="flex items-center gap-2 rounded-2xl border border-slate-300 bg-canvas px-3 py-2 focus-within:border-accent focus-within:bg-white">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={captures.length === 0 || busy}
              placeholder={
                captures.length === 0
                  ? 'Save a note or screenshot first to chat with it...'
                  : 'Ask anything, or type "revise...", "quiz me...", "show formulas"...'
              }
              className="min-w-0 flex-1 bg-transparent px-1 text-sm text-ink placeholder:text-muted focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || busy || captures.length === 0}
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

function ToolLoadingPill({ label }: { label: string }) {
  return (
    <div className="my-1 inline-flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-xs text-muted">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
      {label}
    </div>
  );
}

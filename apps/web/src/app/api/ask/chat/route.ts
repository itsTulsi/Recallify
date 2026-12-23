import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { AIOrchestrator } from '@recallify/ai';
import { hybridSearchCaptures, listCaptures } from '@recallify/db';
import { CaptureTypeSchema, type AIRuntimeSettings } from '@recallify/shared';
import { convertToModelMessages, stepCountIs, streamText, tool, type UIMessage } from 'ai';
import { z } from 'zod';
import { getAuthContext } from '@/lib/auth-helpers';
import { enforceAIRateLimit } from '@/lib/rate-limit';
import { getServerAISettings } from '@/lib/settings';

const LocalContextSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: CaptureTypeSchema,
  summary: z.string().nullable().optional(),
  visual_explanation: z.string().nullable().optional(),
  extracted_text: z.string().nullable().optional(),
  raw_content: z.string().nullable().optional(),
  key_concepts: z.array(z.string()).default([]),
  captured_at: z.string(),
  score: z.number().optional(),
});

function extractLatestUserText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role !== 'user') continue;
    const text = (m.parts ?? [])
      .filter((p): p is { type: 'text'; text: string } => p.type === 'text' && typeof p.text === 'string')
      .map((p) => p.text)
      .join(' ')
      .trim();
    if (text) return text;
  }
  return '';
}

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request).catch(() => null);
    const body = (await request.json()) as {
      messages?: UIMessage[];
      localContexts?: Array<z.infer<typeof LocalContextSchema>>;
      ai_settings?: Partial<AIRuntimeSettings>;
    };

    const messages = Array.isArray(body.messages) ? body.messages : [];
    const customSettings = body.ai_settings;

    const rateLimited = await enforceAIRateLimit(request, auth, {
      hasCustomApiKey: Boolean(customSettings?.cloudApiKey?.trim()),
      preferLocal: Boolean(customSettings?.preferOffline),
      scope: 'ask',
    });
    if (rateLimited) return rateLimited;

    const settings = getServerAISettings(customSettings);
    if (!settings.cloudApiKey) {
      return NextResponse.json(
        { error: 'Cloud Gemini API key is required for interactive streaming chat.' },
        { status: 503 }
      );
    }

    const question = extractLatestUserText(messages);
    const orchestrator = new AIOrchestrator(settings, { fetchFn: ipv4Fetch });

    let contexts: Array<{
      id: string;
      title: string;
      type: z.infer<typeof CaptureTypeSchema>;
      summary?: string | null;
      visual_explanation?: string | null;
      extracted_text?: string | null;
      raw_content?: string | null;
      key_concepts: string[];
      captured_at: string;
    }> = [];

    if (auth && question) {
      const { cloudEmbedding } = await orchestrator.embedQuery(question, true).catch(() => ({
        cloudEmbedding: null,
      }));
      const hits = await hybridSearchCaptures(auth.userId, {
        queryText: question,
        queryEmbedding: cloudEmbedding,
        filters: { limit: 6 },
      });
      if (hits.length > 0) {
        contexts = hits.map((h) => h.capture);
      } else {
        contexts = await listCaptures(auth.userId, { limit: 6 });
      }
    } else {
      const parsedLocal = z.array(LocalContextSchema).safeParse(body.localContexts ?? []);
      contexts = parsedLocal.success ? parsedLocal.data.slice(0, 6) : [];
    }

    const contextLookup = new Map(contexts.map((c) => [c.id, c]));
    const contextBlock =
      contexts.length === 0
        ? 'No saved memories yet.'
        : contexts
            .map((c, i) => {
              const snippet = [c.summary, c.visual_explanation, c.extracted_text, c.raw_content]
                .filter(Boolean)
                .join('\n')
                .slice(0, 1600);
              return `[Source ${i + 1}] id="${c.id}" | title="${c.title}" | type=${c.type} | date=${c.captured_at.slice(0, 10)} | tags=${c.key_concepts.join(', ')}\n${snippet}`;
            })
            .join('\n\n---\n\n');

    const googleProvider = createGoogleGenerativeAI({
      apiKey: settings.cloudApiKey,
      fetch: ipv4Fetch,
    });

    const tools = {
      showFlashcards: tool({
        description:
          'Render interactive flip flashcards in the chat UI. Use when the user asks to revise a topic, make flashcards, or study concepts.',
        inputSchema: z.object({
          topic: z.string(),
          cards: z
            .array(
              z.object({
                question: z.string(),
                answer: z.string(),
                hint: z.string().nullable().optional(),
              })
            )
            .min(1)
            .max(6),
        }),
        execute: async (input) => input,
      }),
      showQuiz: tool({
        description:
          'Render an interactive multiple-choice quiz card in the chat UI. Use when the user asks for a quiz, test, or practice questions.',
        inputSchema: z.object({
          title: z.string(),
          questions: z
            .array(
              z.object({
                question: z.string(),
                options: z.array(z.string()).min(2).max(4),
                correctIndex: z.number().int().min(0).max(3),
                explanation: z.string(),
              })
            )
            .min(1)
            .max(5),
        }),
        execute: async (input) => input,
      }),
      showFormulaCard: tool({
        description:
          'Render a dedicated LaTeX formula card in the chat UI. Use when explaining a formula, law, complexity bound, or key equation.',
        inputSchema: z.object({
          title: z.string(),
          formulaLatex: z.string().describe('LaTeX expression without surrounding $$ delimiters'),
          variables: z.array(z.string()).default([]),
          whenToUse: z.string(),
          commonMistake: z.string().nullable().optional(),
        }),
        execute: async (input) => input,
      }),
      showSources: tool({
        description:
          'Attach clickable links to the saved user memories used to answer the question.',
        inputSchema: z.object({
          captureIds: z.array(z.string()).min(1).max(6),
        }),
        execute: async ({ captureIds }) => {
          const matched = captureIds
            .map((id) => contextLookup.get(id))
            .filter((c): c is NonNullable<typeof c> => Boolean(c))
            .map((c) => ({
              id: c.id,
              title: c.title,
              type: c.type,
              snippet: (c.summary || c.visual_explanation || c.raw_content || '').slice(0, 180),
            }));
          return { sources: matched };
        },
      }),
    };

    const result = streamText({
      model: googleProvider(settings.cloudModel || 'gemini-3-flash-preview'),
      system: `You are Recallify, an interactive study companion answering strictly from the user's saved memories below.
Guidelines:
- Always stay grounded in the Saved Memories below. If the user asks about a topic not yet in their memories, state that clearly and offer general guidance only if helpful.
- Whenever you answer from saved memories, call showSources with the exact id strings you used so the user gets clickable links.
- Whenever the user asks to revise (e.g. "revise DBMS", "help me memorize..."), call showFlashcards with 3-5 active-recall flip cards!
- Whenever the user asks for a quiz or practice questions, call showQuiz with interactive multiple-choice questions!
- Whenever a mathematical/physics/CS formula is central, call showFormulaCard alongside your concise explanation!
- Keep prose concise because your interactive cards already render structured details cleanly.

Saved Memories:
${contextBlock}`,
      messages: await convertToModelMessages(messages),
      tools,
      stopWhen: stepCountIs(4),
    });

    return result.toUIMessageStreamResponse();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Interactive chat failed';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

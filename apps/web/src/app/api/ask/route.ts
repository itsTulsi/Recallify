import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { AIOrchestrator } from '@recallify/ai';
import { hybridSearchCaptures, listCaptures } from '@recallify/db';
import { CaptureTypeSchema, type AIRuntimeSettings, type AskMemorySource } from '@recallify/shared';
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

const AskBodySchema = z.object({
  question: z.string().min(1).max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      })
    )
    .optional(),
  localContexts: z.array(LocalContextSchema).optional(),
  ai_settings: z.record(z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request).catch(() => null);
    const json = await request.json();
    const parsed = AskBodySchema.parse(json);
    const customSettings = parsed.ai_settings as Partial<AIRuntimeSettings> | undefined;

    const rateLimited = await enforceAIRateLimit(request, auth, {
      hasCustomApiKey: Boolean(customSettings?.cloudApiKey?.trim()),
      preferLocal: Boolean(customSettings?.preferOffline),
      scope: 'ask',
    });
    if (rateLimited) return rateLimited;

    const settings = getServerAISettings(customSettings);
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
      score: number;
    }> = [];

    if (auth) {
      const { cloudEmbedding } = await orchestrator.embedQuery(parsed.question, true).catch(() => ({
        cloudEmbedding: null,
      }));
      const hits = await hybridSearchCaptures(auth.userId, {
        queryText: parsed.question,
        queryEmbedding: cloudEmbedding,
        filters: { limit: 6 },
      });
      if (hits.length > 0) {
        contexts = hits.map((h) => ({
          id: h.capture.id,
          title: h.capture.title,
          type: h.capture.type,
          summary: h.capture.summary,
          visual_explanation: h.capture.visual_explanation,
          extracted_text: h.capture.extracted_text,
          raw_content: h.capture.raw_content,
          key_concepts: h.capture.key_concepts,
          captured_at: h.capture.captured_at,
          score: h.score,
        }));
      } else {
        const recent = await listCaptures(auth.userId, { limit: 5 });
        contexts = recent.map((c) => ({
          id: c.id,
          title: c.title,
          type: c.type,
          summary: c.summary,
          visual_explanation: c.visual_explanation,
          extracted_text: c.extracted_text,
          raw_content: c.raw_content,
          key_concepts: c.key_concepts,
          captured_at: c.captured_at,
          score: 0.4,
        }));
      }
    } else {
      contexts = (parsed.localContexts ?? []).slice(0, 6).map((c) => ({
        ...c,
        score: c.score ?? 0.5,
      }));
    }

    const reply = await orchestrator.askMemories({
      question: parsed.question,
      contexts,
      history: parsed.history,
      isOnline: true,
    });

    const citedSet = new Set(reply.citedIds);
    const sources: AskMemorySource[] = contexts
      .filter((c) => citedSet.size === 0 || citedSet.has(c.id))
      .map((c) => ({
        id: c.id,
        title: c.title,
        type: c.type,
        snippet: (
          c.summary ||
          c.visual_explanation ||
          c.extracted_text ||
          c.raw_content ||
          ''
        ).slice(0, 200),
        captured_at: c.captured_at,
        score: c.score,
      }));

    return NextResponse.json({
      answer: reply.answer,
      sources,
      followUps: reply.followUps,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to answer from memories';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

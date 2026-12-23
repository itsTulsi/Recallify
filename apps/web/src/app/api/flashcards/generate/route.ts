import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { AIOrchestrator } from '@recallify/ai';
import { insertFlashcards } from '@recallify/db';
import type { AIRuntimeSettings } from '@recallify/shared';
import { z } from 'zod';
import { getAuthContext } from '@/lib/auth-helpers';
import { enforceAIRateLimit } from '@/lib/rate-limit';
import { getServerAISettings } from '@/lib/settings';

const GenerateCardsSchema = z.object({
  capture_id: z.string(),
  title: z.string(),
  summary: z.string().nullable().optional(),
  visual_explanation: z.string().nullable().optional(),
  extracted_text: z.string().nullable().optional(),
  raw_content: z.string().nullable().optional(),
  key_concepts: z.array(z.string()).default([]),
  count: z.number().int().min(2).max(8).default(4),
  ai_settings: z.record(z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request).catch(() => null);
    const json = await request.json();
    const parsed = GenerateCardsSchema.parse(json);
    const customSettings = parsed.ai_settings as Partial<AIRuntimeSettings> | undefined;

    const rateLimited = await enforceAIRateLimit(request, auth, {
      hasCustomApiKey: Boolean(customSettings?.cloudApiKey?.trim()),
      preferLocal: Boolean(customSettings?.preferOffline),
      scope: 'flashcards',
    });
    if (rateLimited) return rateLimited;

    const settings = getServerAISettings(customSettings);
    const orchestrator = new AIOrchestrator(settings, { fetchFn: ipv4Fetch });

    const generated = await orchestrator.generateFlashcards({
      title: parsed.title,
      summary: parsed.summary,
      visual_explanation: parsed.visual_explanation,
      extracted_text: parsed.extracted_text,
      raw_content: parsed.raw_content,
      key_concepts: parsed.key_concepts,
      count: parsed.count,
      isOnline: true,
    });

    if (auth) {
      const saved = await insertFlashcards(auth.userId, parsed.capture_id, generated);
      return NextResponse.json({ flashcards: saved });
    }

    const now = new Date().toISOString();
    const localCards = generated.map((g) => ({
      id: crypto.randomUUID(),
      user_id: 'local-user',
      capture_id: parsed.capture_id,
      capture_title: parsed.title,
      question: g.question,
      answer: g.answer,
      hint: g.hint,
      ease_factor: 2.5,
      interval_days: 0,
      repetitions: 0,
      next_review_at: now,
      last_reviewed_at: null,
      created_at: now,
      updated_at: now,
    }));

    return NextResponse.json({ flashcards: localCards });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate flashcards';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { AIOrchestrator } from '@recallify/ai';
import { listCaptures } from '@recallify/db';
import type { AIRuntimeSettings } from '@recallify/shared';
import { z } from 'zod';
import { getAuthContext } from '@/lib/auth-helpers';
import { enforceAIRateLimit } from '@/lib/rate-limit';
import { getServerAISettings } from '@/lib/settings';

const ExamBodySchema = z.object({
  notebookId: z.string().nullable().optional(),
  notebookName: z.string().min(1).max(120),
  localCaptures: z
    .array(
      z.object({
        title: z.string(),
        summary: z.string().nullable().optional(),
        visual_explanation: z.string().nullable().optional(),
        extracted_text: z.string().nullable().optional(),
        raw_content: z.string().nullable().optional(),
        key_concepts: z.array(z.string()).default([]),
      })
    )
    .optional(),
  ai_settings: z.record(z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request).catch(() => null);
    const json = await request.json();
    const parsed = ExamBodySchema.parse(json);
    const customSettings = parsed.ai_settings as Partial<AIRuntimeSettings> | undefined;

    const rateLimited = await enforceAIRateLimit(request, auth, {
      hasCustomApiKey: Boolean(customSettings?.cloudApiKey?.trim()),
      preferLocal: Boolean(customSettings?.preferOffline),
      scope: 'exam',
    });
    if (rateLimited) return rateLimited;

    let captures = parsed.localCaptures ?? [];
    if (auth) {
      const dbCaptures = await listCaptures(auth.userId, {
        notebook_id: parsed.notebookId || undefined,
        limit: 30,
      });
      if (dbCaptures.length > 0) {
        captures = dbCaptures.map((c) => ({
          title: c.title,
          summary: c.summary,
          visual_explanation: c.visual_explanation,
          extracted_text: c.extracted_text,
          raw_content: c.raw_content,
          key_concepts: c.key_concepts,
        }));
      }
    }

    if (captures.length === 0) {
      return NextResponse.json(
        { error: 'This notebook has no saved memories yet. Add a note or slide deck first.' },
        { status: 400 }
      );
    }

    const orchestrator = new AIOrchestrator(getServerAISettings(customSettings), {
      fetchFn: ipv4Fetch,
    });
    const examKit = await orchestrator.generateExamKit({
      notebookName: parsed.notebookName,
      captures,
      isOnline: true,
    });

    return NextResponse.json({ examKit });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to build Exam Prep Kit';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

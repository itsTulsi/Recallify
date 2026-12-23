import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { AIOrchestrator } from '@recallify/ai';
import { CaptureTypeSchema, type AIRuntimeSettings } from '@recallify/shared';
import { z } from 'zod';
import { getAuthContext } from '@/lib/auth-helpers';
import { enforceAIRateLimit } from '@/lib/rate-limit';
import { getServerAISettings } from '@/lib/settings';

const AnalyzeBodySchema = z.object({
  type: CaptureTypeSchema,
  titleHint: z.string().nullable().optional(),
  textContent: z.string().nullable().optional(),
  sourceUrl: z.string().nullable().optional(),
  imageBase64: z.string().nullable().optional(),
  imageMimeType: z.string().nullable().optional(),
  existingNotebooks: z.array(z.string()).default([]),
  isOnline: z.boolean().optional(),
  aiSettings: z.record(z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request).catch(() => null);
    const json = await request.json();
    const parsed = AnalyzeBodySchema.parse(json);
    const customSettings = parsed.aiSettings as Partial<AIRuntimeSettings> | undefined;

    const rateLimited = await enforceAIRateLimit(request, auth, {
      hasCustomApiKey: Boolean(customSettings?.cloudApiKey?.trim()),
      preferLocal: Boolean(customSettings?.preferOffline),
      scope: 'analyze',
    });
    if (rateLimited) return rateLimited;

    const settings = getServerAISettings(customSettings);
    const orchestrator = new AIOrchestrator(settings, { fetchFn: ipv4Fetch });

    const result = await orchestrator.processCapture({
      type: parsed.type,
      titleHint: parsed.titleHint,
      textContent: parsed.textContent,
      sourceUrl: parsed.sourceUrl,
      imageBase64: parsed.imageBase64,
      imageMimeType: parsed.imageMimeType,
      existingNotebooks: parsed.existingNotebooks,
      isOnline: parsed.isOnline ?? true,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to analyze capture';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

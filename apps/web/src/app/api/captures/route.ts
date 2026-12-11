import { NextResponse } from 'next/server';
import { AIOrchestrator } from '@recallify/ai';
import {
  getScreenshotSignedUrl,
  listCaptures,
  listNotebooks,
  resolveOrCreateNotebook,
  saveCaptureChunks,
  uploadScreenshot,
} from '@recallify/db';
import {
  CreateCaptureInputSchema,
  extractDomain,
  type AIRuntimeSettings,
  type CaptureType,
} from '@recallify/shared';
import { getAuthContext } from '@/lib/auth-helpers';
import { getServerAISettings } from '@/lib/settings';

export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized or Supabase not configured' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const typeParam = searchParams.get('type') as CaptureType | null;
  const notebookId = searchParams.get('notebook_id') || undefined;
  const concept = searchParams.get('concept') || undefined;

  const captures = await listCaptures(auth.supabase, {
    type: typeParam || undefined,
    notebook_id: notebookId,
    concept,
    limit: 100,
  });

  const enriched = await Promise.all(
    captures.map(async (c) => ({
      ...c,
      screenshot_url: c.screenshot_path
        ? await getScreenshotSignedUrl(auth.supabase, c.screenshot_path)
        : null,
    }))
  );

  return NextResponse.json({ captures: enriched });
}

export async function POST(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized or Supabase not configured' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const input = CreateCaptureInputSchema.parse(body);
    const aiSettings = getServerAISettings(
      body.ai_settings as Partial<AIRuntimeSettings> | undefined
    );

    const captureId = input.id ?? crypto.randomUUID();
    let screenshotPath = input.screenshot_path ?? null;

    if (input.image_base64) {
      const cleanBase64 = input.image_base64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
      const bytes = Uint8Array.from(Buffer.from(cleanBase64, 'base64'));
      screenshotPath = await uploadScreenshot(
        auth.supabase,
        auth.userId,
        captureId,
        bytes,
        input.image_mime_type || 'image/png'
      );
    }

    const existingNotebooks = await listNotebooks(auth.supabase);
    const orchestrator = new AIOrchestrator(aiSettings);

    const aiResult = await orchestrator.processCapture({
      type: input.type,
      titleHint: input.title,
      textContent: input.raw_content ?? input.extracted_text,
      sourceUrl: input.source_url,
      imageBase64: input.image_base64,
      imageMimeType: input.image_mime_type,
      existingNotebooks: existingNotebooks.map((n) => n.name),
      isOnline: true,
    });

    let notebookId = input.notebook_id ?? null;
    if (!notebookId) {
      const nb = await resolveOrCreateNotebook(
        auth.supabase,
        auth.userId,
        aiResult.analysis.suggested_notebook
      );
      notebookId = nb.id;
    }

    const row = {
      id: captureId,
      user_id: auth.userId,
      notebook_id: notebookId,
      type: input.type,
      title: input.title?.trim() || aiResult.analysis.title,
      raw_content: input.raw_content ?? null,
      extracted_text: aiResult.analysis.ocr_text ?? input.extracted_text ?? null,
      visual_explanation: aiResult.analysis.visual_explanation,
      summary: aiResult.analysis.summary,
      key_concepts: aiResult.analysis.key_concepts,
      source_url: input.source_url ?? null,
      source_domain: extractDomain(input.source_url),
      screenshot_path: screenshotPath,
      captured_at: input.captured_at ?? new Date().toISOString(),
      ai_provider: aiResult.providerUsed,
      needs_visual_analysis: aiResult.needsVisualAnalysis,
      processing_status: 'completed',
      embedding: aiResult.embedding,
    };

    const { data, error } = await auth.supabase
      .from('captures')
      .upsert(row, { onConflict: 'id' })
      .select('*, notebook:notebooks(*)')
      .single();

    if (error) throw error;

    if (aiResult.chunks.length > 0) {
      await saveCaptureChunks(auth.supabase, auth.userId, captureId, aiResult.chunks);
    }

    const screenshot_url = screenshotPath
      ? await getScreenshotSignedUrl(auth.supabase, screenshotPath)
      : null;

    return NextResponse.json({ capture: { ...data, screenshot_url } }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create capture';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { AIOrchestrator } from '@recallify/ai';
import {
  listCaptures,
  listNotebooks,
  resolveOrCreateNotebook,
  saveCaptureChunks,
  saveScreenshotFile,
  upsertCapture,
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
    return NextResponse.json({ error: 'Unauthorized or database not configured' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const typeParam = searchParams.get('type') as CaptureType | null;
  const notebookId = searchParams.get('notebook_id') || undefined;
  const concept = searchParams.get('concept') || undefined;
  const fromDate = searchParams.get('from_date') || undefined;
  const toDate = searchParams.get('to_date') || undefined;

  const captures = await listCaptures(auth.userId, {
    type: typeParam || undefined,
    notebook_id: notebookId,
    concept,
    from_date: fromDate,
    to_date: toDate,
    limit: 100,
  });

  return NextResponse.json({ captures });
}

export async function POST(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized or database not configured' }, { status: 401 });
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
      const cleanBase64 = input.image_base64.replace(/^data:[^;]+;base64,/, '');
      const bytes = Uint8Array.from(Buffer.from(cleanBase64, 'base64'));
      screenshotPath = await saveScreenshotFile(
        auth.userId,
        captureId,
        bytes,
        input.image_mime_type || 'image/png'
      );
    }

    const existingNotebooks = await listNotebooks(auth.userId);
    const orchestrator = new AIOrchestrator(aiSettings, { fetchFn: ipv4Fetch });

    const preAnalyzed = body.ai_analysis as
      | {
          title?: string;
          summary?: string;
          visual_explanation?: string | null;
          ocr_text?: string | null;
          key_concepts?: string[];
          suggested_notebook?: string;
          visual_regions?: unknown[];
        }
      | undefined;

    let aiResult;
    if (preAnalyzed && typeof preAnalyzed.summary === 'string' && typeof preAnalyzed.title === 'string') {
      const searchable = [preAnalyzed.title, preAnalyzed.summary, preAnalyzed.visual_explanation, preAnalyzed.ocr_text]
        .filter(Boolean)
        .join('\n\n');
      const { cloudEmbedding } = await orchestrator.embedQuery(searchable, true).catch(() => ({
        cloudEmbedding: null,
      }));
      aiResult = {
        analysis: {
          title: preAnalyzed.title,
          summary: preAnalyzed.summary,
          visual_explanation: preAnalyzed.visual_explanation ?? null,
          ocr_text: preAnalyzed.ocr_text ?? null,
          key_concepts: Array.isArray(preAnalyzed.key_concepts) ? preAnalyzed.key_concepts : [],
          suggested_notebook: preAnalyzed.suggested_notebook || 'General',
          visual_regions: input.visual_regions ?? [],
        },
        providerUsed: 'cloud' as const,
        needsVisualAnalysis: false,
        embedding: cloudEmbedding,
        chunks: [] as Array<{ chunk_index: number; content: string; embedding: number[] }>,
      };
    } else {
      aiResult = await orchestrator.processCapture({
        type: input.type,
        titleHint: input.title,
        textContent: input.raw_content ?? input.extracted_text,
        sourceUrl: input.source_url,
        imageBase64: input.image_base64,
        imageMimeType: input.image_mime_type,
        existingNotebooks: existingNotebooks.map((n) => n.name),
        isOnline: true,
      });
    }

    let notebookId = input.notebook_id ?? null;
    if (!notebookId) {
      const nb = await resolveOrCreateNotebook(
        auth.userId,
        aiResult.analysis.suggested_notebook
      );
      notebookId = nb.id;
    }

    const capture = await upsertCapture({
      id: captureId,
      user_id: auth.userId,
      notebook_id: notebookId,
      type: input.type,
      title: input.title?.trim() || aiResult.analysis.title,
      raw_content: input.raw_content ?? null,
      extracted_text: aiResult.analysis.ocr_text ?? input.extracted_text ?? null,
      visual_explanation: aiResult.analysis.visual_explanation,
      visual_regions: input.visual_regions ?? aiResult.analysis.visual_regions ?? [],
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
    });

    if (aiResult.chunks.length > 0) {
      await saveCaptureChunks(auth.userId, captureId, aiResult.chunks);
    }

    return NextResponse.json({ capture }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create capture';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

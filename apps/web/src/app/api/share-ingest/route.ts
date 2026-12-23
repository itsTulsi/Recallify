import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { AIOrchestrator } from '@recallify/ai';
import {
  listNotebooks,
  resolveOrCreateNotebook,
  saveCaptureChunks,
  saveScreenshotFile,
  upsertCapture,
} from '@recallify/db';
import { extractDomain, type CaptureType } from '@recallify/shared';
import { z } from 'zod';
import { getAuthContext } from '@/lib/auth-helpers';
import { getServerAISettings } from '@/lib/settings';

const ShareIngestSchema = z.object({
  title: z.string().nullable().optional(),
  text: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  imageBase64: z.string().nullable().optional(),
  imageMimeType: z.string().nullable().optional(),
});

/**
 * Mobile / iOS Apple Shortcut ingestion endpoint.
 * Accepts Authorization: Bearer <token> or session cookie to save shared screenshots/notes directly.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json(
      { error: 'Unauthorized. Pass your Recallify Access Token in Authorization: Bearer <token>.' },
      { status: 401 }
    );
  }

  try {
    const contentType = request.headers.get('content-type') || '';
    let title: string | null = null;
    let text: string | null = null;
    let url: string | null = null;
    let imageBase64: string | null = null;
    let imageMimeType: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      title = (form.get('title') as string | null) ?? null;
      text = (form.get('text') as string | null) ?? null;
      url = (form.get('url') as string | null) ?? null;
      const file = form.get('file') || form.get('files');
      if (file && typeof (file as Blob).arrayBuffer === 'function') {
        const blob = file as Blob;
        const buf = Buffer.from(await blob.arrayBuffer());
        imageMimeType = blob.type || 'image/png';
        imageBase64 = `data:${imageMimeType};base64,${buf.toString('base64')}`;
      }
    } else {
      const parsed = ShareIngestSchema.parse(await request.json());
      title = parsed.title ?? null;
      text = parsed.text ?? null;
      url = parsed.url ?? null;
      imageBase64 = parsed.imageBase64 ?? null;
      imageMimeType = parsed.imageMimeType ?? null;
    }

    const type: CaptureType = imageBase64 ? 'screenshot' : url ? 'webpage' : 'note';
    const captureId = crypto.randomUUID();
    let screenshotPath: string | null = null;

    if (imageBase64) {
      const clean = imageBase64.replace(/^data:[^;]+;base64,/, '');
      const bytes = Uint8Array.from(Buffer.from(clean, 'base64'));
      screenshotPath = await saveScreenshotFile(
        auth.userId,
        captureId,
        bytes,
        imageMimeType || 'image/png'
      );
    }

    const existingNotebooks = await listNotebooks(auth.userId);
    const orchestrator = new AIOrchestrator(getServerAISettings(), { fetchFn: ipv4Fetch });
    const aiResult = await orchestrator.processCapture({
      type,
      titleHint: title,
      textContent: text,
      sourceUrl: url,
      imageBase64,
      imageMimeType,
      existingNotebooks: existingNotebooks.map((n) => n.name),
      isOnline: true,
    });

    const nb = await resolveOrCreateNotebook(auth.userId, aiResult.analysis.suggested_notebook);
    const capture = await upsertCapture({
      id: captureId,
      user_id: auth.userId,
      notebook_id: nb.id,
      type,
      title: title?.trim() || aiResult.analysis.title,
      raw_content: text,
      extracted_text: aiResult.analysis.ocr_text ?? null,
      visual_explanation: aiResult.analysis.visual_explanation,
      summary: aiResult.analysis.summary,
      key_concepts: aiResult.analysis.key_concepts,
      source_url: url,
      source_domain: extractDomain(url),
      screenshot_path: screenshotPath,
      captured_at: new Date().toISOString(),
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
    const message = err instanceof Error ? err.message : 'Share ingest failed';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

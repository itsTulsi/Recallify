import { NextResponse } from 'next/server';
import { AIOrchestrator } from '@recallify/ai';
import { getScreenshotSignedUrl, hybridSearchCaptures } from '@recallify/db';
import { SearchQuerySchema, type AIRuntimeSettings } from '@recallify/shared';
import { getAuthContext } from '@/lib/auth-helpers';
import { getServerAISettings } from '@/lib/settings';

export async function POST(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const parsed = SearchQuerySchema.parse(body);
    const aiSettings = getServerAISettings(
      body.ai_settings as Partial<AIRuntimeSettings> | undefined
    );

    const orchestrator = new AIOrchestrator(aiSettings);
    const { cloudEmbedding } = await orchestrator.embedQuery(parsed.query, true);

    const results = await hybridSearchCaptures(auth.supabase, {
      queryText: parsed.query,
      queryEmbedding: cloudEmbedding,
      filters: {
        notebook_id: parsed.notebook_id,
        type: parsed.type,
        concept: parsed.concept,
        from_date: parsed.from_date,
        to_date: parsed.to_date,
        limit: parsed.limit,
      },
    });

    const enriched = await Promise.all(
      results.map(async (r) => ({
        ...r,
        capture: {
          ...r.capture,
          screenshot_url: r.capture.screenshot_path
            ? await getScreenshotSignedUrl(auth.supabase, r.capture.screenshot_path)
            : null,
        },
      }))
    );

    return NextResponse.json({ results: enriched });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Search failed';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

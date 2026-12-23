import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { AIAnalysisResultSchema, type AIRuntimeSettings } from '@recallify/shared';
import { Output, streamText } from 'ai';
import { z } from 'zod';
import { getAuthContext } from '@/lib/auth-helpers';
import { enforceAIRateLimit } from '@/lib/rate-limit';
import { getServerAISettings } from '@/lib/settings';

const ScanStreamBodySchema = z.object({
  imageBase64: z.string().min(10),
  imageMimeType: z.string().default('image/png'),
  titleHint: z.string().nullable().optional(),
  textContent: z.string().nullable().optional(),
  sourceUrl: z.string().nullable().optional(),
  existingNotebooks: z.array(z.string()).default([]),
  aiSettings: z.record(z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request).catch(() => null);
    const json = await request.json();
    const parsed = ScanStreamBodySchema.parse(json);
    const customSettings = parsed.aiSettings as Partial<AIRuntimeSettings> | undefined;

    const rateLimited = await enforceAIRateLimit(request, auth, {
      hasCustomApiKey: Boolean(customSettings?.cloudApiKey?.trim()),
      preferLocal: Boolean(customSettings?.preferOffline),
      scope: 'analyze',
    });
    if (rateLimited) return rateLimited;

    const settings = getServerAISettings(customSettings);
    if (!settings.cloudApiKey || settings.preferOffline) {
      return NextResponse.json(
        { error: 'Cloud Gemini key unavailable for streaming scan; using fallback analyzer.' },
        { status: 503 }
      );
    }

    const googleProvider = createGoogleGenerativeAI({
      apiKey: settings.cloudApiKey,
      fetch: ipv4Fetch,
    });

    const notebooks =
      parsed.existingNotebooks.length > 0
        ? parsed.existingNotebooks.join(', ')
        : 'General, Research, Engineering, Design';

    const cleanBase64 = parsed.imageBase64.replace(/^data:[^;]+;base64,/, '');

    const result = streamText({
      model: googleProvider(settings.cloudModel || 'gemini-3-flash-preview'),
      output: Output.object({ schema: AIAnalysisResultSchema }),
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `Study this screenshot deeply and return structured study notes + bounding boxes.
Instructions:
1. "title": Concise descriptive title.
2. "key_concepts": 3 to 8 crisp topic tags.
3. "suggested_notebook": Best fit from [${notebooks}], or a concise new 1-2 word category.
4. "visual_regions": Up to 6 clickable hotspots inside the image (formulas, errors, code blocks, or key diagrams). Each must include:
   - "label": Short 2-5 word label
   - "kind": "formula" | "error" | "diagram" | "text"
   - "box_2d": [ymin, xmin, ymax, xmax] normalized coordinates on a 0..1000 scale
   - "explanation": Clear 1-3 sentence explanation (with LaTeX $...$ or fix steps if it is an error).
5. "summary": Clear Markdown summary with LaTeX ($...$ / $$...$$) where relevant and "### Troubleshooting & Fix Suggestions" if any error appears.
6. "visual_explanation": Detailed Markdown explanation of the image, diagrams, formulas, and concepts.
7. "ocr_text": Verbatim readable text inside the image (or null).
${parsed.titleHint ? `Title hint: ${parsed.titleHint}\n` : ''}${parsed.textContent ? `Personal context: ${parsed.textContent}\n` : ''}${parsed.sourceUrl ? `Source URL: ${parsed.sourceUrl}\n` : ''}`,
            },
            {
              type: 'file',
              data: cleanBase64,
              mediaType: parsed.imageMimeType || 'image/png',
            },
          ],
        },
      ],
    });

    return result.toTextStreamResponse();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Streaming scan failed';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

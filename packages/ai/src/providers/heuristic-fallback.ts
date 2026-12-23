import type { AIAnalysisResult, CaptureType } from '@recallify/shared';
import { extractDomain } from '@recallify/shared';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'have', 'are',
  'was', 'were', 'will', 'into', 'about', 'http', 'https', 'www', 'com',
  'org', 'net', 'html', 'page', 'note', 'what', 'when', 'where', 'which',
  'their', 'there', 'they', 'been', 'being', 'more', 'than', 'also', 'only',
]);

export type OcrRunner = (imageBase64: string) => Promise<string>;

/**
 * Runs Tesseract.js OCR in-browser or Node when no Vision LLM is reachable,
 * bounded by a strict timeout so a missing/crashed worker never hangs the request.
 */
export async function runTesseractOCR(imageBase64: string, timeoutMs = 12000): Promise<string> {
  const dataUri = imageBase64.startsWith('data:')
    ? imageBase64
    : `data:image/png;base64,${imageBase64}`;

  const { createWorker } = await import('tesseract.js');

  const work = (async () => {
    const worker = await createWorker('eng');
    try {
      const {
        data: { text },
      } = await worker.recognize(dataUri);
      return text.trim();
    } finally {
      await worker.terminate().catch(() => undefined);
    }
  })();

  const timeout = new Promise<string>((_, reject) =>
    setTimeout(() => reject(new Error('Tesseract OCR timed out')), timeoutMs)
  );

  return Promise.race([work, timeout]);
}

export function extractTopKeywords(text: string, limit = 6): string[] {
  const counts = new Map<string, number>();
  const words = text.toLowerCase().match(/[a-z][a-z0-9-]{3,24}/g) ?? [];
  for (const w of words) {
    if (STOP_WORDS.has(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word.charAt(0).toUpperCase() + word.slice(1));
}

export function suggestNotebookHeuristic(
  sourceUrl: string | null | undefined,
  text: string,
  existingNotebooks: string[]
): string {
  const domain = extractDomain(sourceUrl)?.toLowerCase() ?? '';
  const lower = text.toLowerCase();

  const rules: Array<{ match: RegExp; category: string }> = [
    { match: /github|stackoverflow|npm|rust|typescript|python|postgres|api|docker|kubernetes/, category: 'Engineering' },
    { match: /arxiv|scholar|paper|study|experiment|hypothesis|dataset/, category: 'Research' },
    { match: /figma|dribbble|css|layout|typography|ui|ux|design/, category: 'Design' },
    { match: /finance|budget|invoice|pricing|revenue|market/, category: 'Finance' },
  ];

  const combined = `${domain} ${lower}`;
  for (const rule of rules) {
    if (rule.match.test(combined)) {
      const existing = existingNotebooks.find((n) => n.toLowerCase() === rule.category.toLowerCase());
      return existing ?? rule.category;
    }
  }

  return existingNotebooks.find((n) => n.toLowerCase() === 'general') ?? existingNotebooks[0] ?? 'General';
}

export async function runHeuristicFallback(params: {
  type: CaptureType;
  titleHint?: string | null;
  textContent?: string | null;
  sourceUrl?: string | null;
  imageBase64?: string | null;
  existingNotebooks: string[];
  ocrRunner?: OcrRunner;
}): Promise<{ analysis: AIAnalysisResult; needsVisualAnalysis: boolean }> {
  let ocrText: string | null = null;
  let needsVisualAnalysis = false;

  if (params.imageBase64) {
    needsVisualAnalysis = true;
    if (!params.imageBase64.startsWith('data:application/pdf')) {
      try {
        const runner = params.ocrRunner ?? runTesseractOCR;
        const extracted = await runner(params.imageBase64);
        ocrText = extracted || null;
      } catch {
        ocrText = null;
      }
    }
  }

  const combinedText = [params.titleHint, params.textContent, ocrText].filter(Boolean).join('\n').trim();
  const firstSentence =
    combinedText
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .find((s) => s.length > 10) ?? '';

  const fallbackTitle =
    params.titleHint?.trim() ||
    firstSentence.slice(0, 80) ||
    (params.type === 'screenshot' ? 'Captured Screenshot (Pending Vision Analysis)' : 'Quick Note');

  const summary =
    firstSentence.slice(0, 320) ||
    (params.type === 'screenshot'
      ? 'Saved offline with OCR fallback; full visual explanation will run when a vision model is available.'
      : 'Saved offline.');

  return {
    analysis: {
      title: fallbackTitle,
      summary,
      visual_explanation: null,
      ocr_text: ocrText,
      key_concepts: extractTopKeywords(combinedText),
      suggested_notebook: suggestNotebookHeuristic(
        params.sourceUrl,
        combinedText,
        params.existingNotebooks
      ),
    },
    needsVisualAnalysis,
  };
}

import { AIAnalysisResultSchema, type AIAnalysisResult, type CaptureType } from '@recallify/shared';

export interface AnalysisPromptInput {
  type: CaptureType;
  titleHint?: string | null;
  textContent?: string | null;
  sourceUrl?: string | null;
  hasImage: boolean;
  existingNotebooks: string[];
}

export function buildAnalysisPrompt(input: AnalysisPromptInput): string {
  const notebooksList =
    input.existingNotebooks.length > 0
      ? input.existingNotebooks.join(', ')
      : 'General, Engineering, Research, Design, Productivity';

  const imageInstructions = input.hasImage
    ? `
IMAGE UNDERSTANDING REQUIREMENTS (CRITICAL):
- Do NOT limit yourself to OCR text extraction. Carefully study the entire image: diagrams, architecture flows, charts/graphs, UI screens, code editors, tables, equations, or scenes.
- In "visual_explanation", write a clear 2-5 sentence explanation of what the image depicts, how visual elements relate to each other, and the key insight/takeaway someone revisiting this memory needs to know.
- In "ocr_text", transcribe any visible text, labels, headings, error messages, or code verbatim. If there is no readable text in the image, set "ocr_text" to null.`
    : `
- Set "visual_explanation" to null and "ocr_text" to null (unless raw text is already supplied separately).`;

  const truncatedText = (input.textContent ?? '').trim().slice(0, 14000);

  return `You are Recallify, an expert personal knowledge management AI assistant.
Analyze the captured item below and return ONLY valid JSON matching this exact schema:
{
  "title": "Concise descriptive title (max 100 chars)",
  "summary": "Clear 2-4 sentence summary capturing the essential information and takeaway",
  "visual_explanation": "Detailed explanation of image contents, diagrams, charts, UI, or scene (or null if no image)",
  "ocr_text": "Verbatim readable text extracted from the image (or null)",
  "key_concepts": ["3 to 8 specific topic/concept tags"],
  "suggested_notebook": "Best matching notebook name from existing notebooks, or a concise new 1-3 word notebook name if none fit"
}
${imageInstructions}

Existing user notebooks: [${notebooksList}]
Prefer picking an existing notebook if it fits well; otherwise propose a clean, reusable category name.

Capture metadata:
- Type: ${input.type}
- Title hint: ${input.titleHint ?? 'None'}
- Source URL: ${input.sourceUrl ?? 'None'}

Text content:
${truncatedText || '(No text body provided)'}
`;
}

/**
 * Extracts and validates AIAnalysisResult JSON from an LLM response,
 * tolerating markdown code fences or surrounding prose.
 */
export function parseAIAnalysisResponse(rawText: string): AIAnalysisResult {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1]?.trim() ?? trimmed;

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;

  const parsed = JSON.parse(jsonSlice) as Record<string, unknown>;
  return AIAnalysisResultSchema.parse({
    title: parsed.title ?? 'Untitled Capture',
    summary: parsed.summary ?? 'Captured knowledge item.',
    visual_explanation:
      typeof parsed.visual_explanation === 'string' && parsed.visual_explanation.trim()
        ? parsed.visual_explanation.trim()
        : null,
    ocr_text:
      typeof parsed.ocr_text === 'string' && parsed.ocr_text.trim()
        ? parsed.ocr_text.trim()
        : null,
    key_concepts: Array.isArray(parsed.key_concepts)
      ? parsed.key_concepts.map((c) => String(c).trim()).filter(Boolean).slice(0, 10)
      : [],
    suggested_notebook:
      typeof parsed.suggested_notebook === 'string' && parsed.suggested_notebook.trim()
        ? parsed.suggested_notebook.trim()
        : 'General',
  });
}

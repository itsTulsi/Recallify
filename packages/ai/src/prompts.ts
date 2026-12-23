import { AIAnalysisResultSchema, type AIAnalysisResult, type CaptureType } from '@recallify/shared';

export interface AnalysisPromptInput {
  type: CaptureType;
  titleHint?: string | null;
  textContent?: string | null;
  sourceUrl?: string | null;
  hasImage: boolean;
  imageMimeType?: string | null;
  existingNotebooks: string[];
}

export function buildAnalysisPrompt(input: AnalysisPromptInput): string {
  const notebooksList =
    input.existingNotebooks.length > 0
      ? input.existingNotebooks.join(', ')
      : 'General, Engineering, Research, Design, Productivity';

  const formattingAndTroubleshootingRules = `
EXPLANATION, LATEX & ERROR-FIX REQUIREMENTS:
- Write clear, well-structured Markdown in "summary" (and "visual_explanation" for images):
  - Start with a crisp 1-2 sentence overview, followed by bulleted key insights or step-by-step explanation when helpful.
  - Whenever math, formulas, equations, algorithms, complexity bounds, or scientific notation appear, format them in valid LaTeX:
    - Inline math: $E = mc^2$ or $O(n \\log n)$
    - Block equations on their own line:
      $$
      \\text{Attention}(Q, K, V) = \\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V
      $$
  - IMPORTANT: Since you are returning JSON, escape every backslash inside JSON strings (e.g., write "\\\\frac" in JSON so it decodes to "\\frac").
- ERROR & TROUBLESHOOTING DETECTION:
  - If the content or image contains ANY error message, exception, stack trace, compiler/runtime failure, HTTP error, broken config, or bug, include a dedicated Markdown section:
    "### Troubleshooting & Fix Suggestions"
    explaining the likely root cause and giving concrete, actionable steps, code snippets, or commands to fix it.`;

  const isPdf = input.imageMimeType?.includes('pdf') ?? false;
  const imageInstructions = isPdf
    ? `
PDF & LECTURE SLIDE UNDERSTANDING REQUIREMENTS (CRITICAL):
- This upload is a PDF document or lecture slide deck. Read ALL pages, diagrams, charts, tables, and formulas carefully.
- In "visual_explanation", write a structured slide-by-slide / section-by-section study guide with key formulas rendered in LaTeX ($...$ / $$...$$), core definitions, and important takeaways.
- In "ocr_text", extract key verbatim headings, formulas, and slide text.`
    : input.hasImage
      ? `
IMAGE UNDERSTANDING REQUIREMENTS (CRITICAL):
- Do NOT limit yourself to OCR text extraction. Carefully study the entire image: diagrams, architecture flows, charts/graphs, UI screens, code editors, terminal output, tables, handwritten/typeset equations, or scenes.
- In "visual_explanation", write a thorough, structured Markdown explanation of what the image depicts, how components relate, any formulas/equations rendered in LaTeX ($...$ / $$...$$), and if the image shows an error or bug, include "### Troubleshooting & Fix Suggestions" with concrete steps to resolve it.
- In "ocr_text", transcribe any visible text, labels, headings, error messages, or code verbatim. If there is no readable text in the image, set "ocr_text" to null.`
      : `
- Set "visual_explanation" to null and "ocr_text" to null (unless raw text is already supplied separately).`;

  const truncatedText = (input.textContent ?? '').trim().slice(0, 14000);

  return `You are Recallify, an expert personal knowledge management and technical tutor AI assistant.
Analyze the captured item below and return ONLY valid JSON matching this exact schema:
{
  "title": "Concise descriptive title (max 100 chars)",
  "summary": "Rich Markdown explanation with overview, key takeaways, LaTeX math ($...$ / $$...$$) where relevant, and '### Troubleshooting & Fix Suggestions' if any error or issue is present",
  "visual_explanation": "Thorough Markdown + LaTeX explanation of image contents, diagrams, charts, UI, equations, and error fix suggestions (or null if no image)",
  "ocr_text": "Verbatim readable text extracted from the image (or null)",
  "key_concepts": ["3 to 8 specific topic/concept tags"],
  "suggested_notebook": "Best matching notebook name from existing notebooks, or a concise new 1-3 word notebook name if none fit",
  "visual_regions": [
    {
      "label": "Short 2-5 word hotspot label",
      "kind": "formula | error | diagram | text",
      "box_2d": [100, 120, 260, 480],
      "explanation": "Concise 1-3 sentence explanation (or error fix) for this region"
    }
  ]
}
${formattingAndTroubleshootingRules}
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

const LATEX_ESCAPE_COLLISION =
  /^(?:frac|forall|flat|beta|binom|bar|big|right|rho|rangle|theta|text|times|tau|tilde|to(?![a-z])|nabla|neq|nu|not(?![a-z]))/;

function repairLatexJsonEscapes(jsonSlice: string): string {
  // Preserve valid \\ pairs while escaping unescaped LaTeX backslashes
  return jsonSlice.replace(/\\\\|\\(?![\\"])/g, (match, offset: number, full: string) => {
    if (match === '\\\\') return match;
    const rest = full.slice(offset + 1);
    if (/^[bfnrtu]/.test(rest)) {
      return LATEX_ESCAPE_COLLISION.test(rest) ? '\\\\' : match;
    }
    return '\\\\';
  });
}

function parseJsonTolerant(jsonSlice: string): Record<string, unknown> {
  const repaired = repairLatexJsonEscapes(jsonSlice);
  try {
    return JSON.parse(repaired) as Record<string, unknown>;
  } catch {
    return JSON.parse(jsonSlice) as Record<string, unknown>;
  }
}

export function extractAndParseJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1]?.trim() ?? trimmed;

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;

  return parseJsonTolerant(jsonSlice);
}

/**
 * Extracts and validates AIAnalysisResult JSON from an LLM response,
 * tolerating markdown code fences, surrounding prose, and unescaped LaTeX backslashes.
 */
export function parseAIAnalysisResponse(rawText: string): AIAnalysisResult {
  const parsed = extractAndParseJsonObject(rawText);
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
    visual_regions: Array.isArray(parsed.visual_regions)
      ? parsed.visual_regions
          .map((r) => r as Record<string, unknown>)
          .filter(
            (r) =>
              typeof r?.label === 'string' &&
              typeof r?.explanation === 'string' &&
              Array.isArray(r?.box_2d) &&
              r.box_2d.length === 4
          )
          .slice(0, 10)
      : [],
  });
}

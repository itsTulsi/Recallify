import type { AIAnalysisResult } from '@recallify/shared';
import { buildAnalysisPrompt, parseAIAnalysisResponse, type AnalysisPromptInput } from '../prompts';

export interface CloudGeminiOptions {
  apiKey: string;
  model?: string;
  embeddingModel?: string;
  fetchFn?: typeof fetch;
}

export interface AnalyzePayload extends AnalysisPromptInput {
  imageBase64?: string | null;
  imageMimeType?: string | null;
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export class CloudGeminiProvider {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly embeddingModel: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: CloudGeminiOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model || 'gemini-2.5-flash';
    this.embeddingModel = options.embeddingModel || 'text-embedding-004';
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async analyze(payload: AnalyzePayload): Promise<AIAnalysisResult> {
    const prompt = buildAnalysisPrompt(payload);
    const parts: Array<Record<string, unknown>> = [{ text: prompt }];

    if (payload.imageBase64) {
      const cleanBase64 = payload.imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
      parts.push({
        inlineData: {
          mimeType: payload.imageMimeType || 'image/png',
          data: cleanBase64,
        },
      });
    }

    const res = await this.fetchFn(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Gemini analyze failed (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error('Gemini returned empty response.');
    }

    return parseAIAnalysisResponse(text);
  }

  async embed(text: string, dimensions = 768): Promise<number[]> {
    const cleanText = text.trim().slice(0, 8000);
    if (!cleanText) return [];

    const res = await this.fetchFn(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(this.embeddingModel)}:embedContent?key=${encodeURIComponent(this.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: `models/${this.embeddingModel}`,
          content: { parts: [{ text: cleanText }] },
          outputDimensionality: dimensions,
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Gemini embedding failed (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as { embedding?: { values?: number[] } };
    const values = json.embedding?.values;
    if (!values || values.length === 0) {
      throw new Error('Gemini returned empty embedding.');
    }
    return values;
  }
}

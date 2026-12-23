import type { AIAnalysisResult } from '@recallify/shared';
import { buildAnalysisPrompt, parseAIAnalysisResponse } from '../prompts';
import type { AnalyzePayload } from './cloud-gemini';

export interface LocalOllamaOptions {
  baseUrl?: string;
  visionModel?: string;
  textModel?: string;
  embedModel?: string;
  fetchFn?: typeof fetch;
}

export interface OllamaHealth {
  reachable: boolean;
  models: string[];
  hasVision: boolean;
  hasText: boolean;
  hasEmbed: boolean;
}

export class LocalOllamaProvider {
  private readonly baseUrl: string;
  private readonly visionModel: string;
  private readonly textModel: string;
  private readonly embedModel: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: LocalOllamaOptions = {}) {
    this.baseUrl = (options.baseUrl || 'http://localhost:11434').replace(/\/$/, '');
    this.visionModel = options.visionModel || 'qwen2.5vl:7b';
    this.textModel = options.textModel || 'llama3.2:latest';
    this.embedModel = options.embedModel || 'nomic-embed-text';
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async checkHealth(timeoutMs = 1800): Promise<OllamaHealth> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await this.fetchFn(`${this.baseUrl}/api/tags`, {
        signal: controller.signal,
      });
      if (!res.ok) {
        return { reachable: false, models: [], hasVision: false, hasText: false, hasEmbed: false };
      }
      const data = (await res.json()) as { models?: Array<{ name: string }> };
      const models = (data.models ?? []).map((m) => m.name);
      const matches = (target: string) =>
        models.some((m) => m === target || m.startsWith(target.split(':')[0] ?? target));

      return {
        reachable: true,
        models,
        hasVision:
          matches(this.visionModel) ||
          models.some((m) => /vision|vl|llava|minicpm-v|moondream/i.test(m)),
        hasText: matches(this.textModel) || models.length > 0,
        hasEmbed:
          matches(this.embedModel) ||
          models.some((m) => /embed|nomic|mxbai|bge/i.test(m)),
      };
    } catch {
      return { reachable: false, models: [], hasVision: false, hasText: false, hasEmbed: false };
    } finally {
      clearTimeout(timer);
    }
  }

  async analyze(payload: AnalyzePayload, overrideModels?: { vision?: string; text?: string }): Promise<AIAnalysisResult> {
    const prompt = buildAnalysisPrompt(payload);
    const hasImage = Boolean(payload.imageBase64);
    const model = hasImage
      ? overrideModels?.vision || this.visionModel
      : overrideModels?.text || this.textModel;

    const cleanBase64 = payload.imageBase64
      ? payload.imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '')
      : null;

    const res = await this.fetchFn(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: 'json',
        messages: [
          {
            role: 'user',
            content: prompt,
            ...(cleanBase64 ? { images: [cleanBase64] } : {}),
          },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Ollama chat failed (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as { message?: { content?: string } };
    const text = json.message?.content;
    if (!text) {
      throw new Error('Ollama returned empty content.');
    }
    return parseAIAnalysisResponse(text);
  }

  async generateJsonText(prompt: string, overrideModel?: string): Promise<string> {
    const model = overrideModel || this.textModel;
    const res = await this.fetchFn(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: 'json',
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) {
      throw new Error(`Ollama json generation failed (${res.status})`);
    }
    const json = (await res.json()) as { message?: { content?: string } };
    const text = json.message?.content;
    if (!text) throw new Error('Ollama returned empty content.');
    return text;
  }

  async embed(text: string): Promise<number[]> {
    const cleanText = text.trim().slice(0, 6000);
    if (!cleanText) return [];

    const res = await this.fetchFn(`${this.baseUrl}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.embedModel,
        input: cleanText,
      }),
    });

    if (!res.ok) {
      throw new Error(`Ollama embed failed (${res.status})`);
    }

    const json = (await res.json()) as { embeddings?: number[][]; embedding?: number[] };
    return json.embeddings?.[0] ?? json.embedding ?? [];
  }
}

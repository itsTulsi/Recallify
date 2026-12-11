import type {
  AIAnalysisResult,
  AIHealthStatus,
  AIProviderType,
  AIRuntimeSettings,
  CaptureType,
} from '@recallify/shared';
import { buildSearchableCaptureText, chunkText } from '@recallify/shared';
import { CloudGeminiProvider } from './providers/cloud-gemini';
import { LocalOllamaProvider } from './providers/local-ollama';
import { runHeuristicFallback, type OcrRunner } from './providers/heuristic-fallback';

export interface OrchestrateInput {
  type: CaptureType;
  titleHint?: string | null;
  textContent?: string | null;
  sourceUrl?: string | null;
  imageBase64?: string | null;
  imageMimeType?: string | null;
  existingNotebooks: string[];
  isOnline?: boolean;
}

export interface OrchestrateOutput {
  analysis: AIAnalysisResult;
  providerUsed: AIProviderType;
  needsVisualAnalysis: boolean;
  embedding: number[] | null;
  localEmbedding: number[] | null;
  chunks: Array<{ chunk_index: number; content: string; embedding: number[] }>;
}

export class AIOrchestrator {
  private readonly settings: AIRuntimeSettings;
  private readonly cloud: CloudGeminiProvider | null;
  private readonly local: LocalOllamaProvider;
  private readonly ocrRunner?: OcrRunner;

  constructor(
    settings: AIRuntimeSettings,
    deps?: { fetchFn?: typeof fetch; ocrRunner?: OcrRunner }
  ) {
    this.settings = settings;
    this.cloud = settings.cloudApiKey
      ? new CloudGeminiProvider({
          apiKey: settings.cloudApiKey,
          model: settings.cloudModel,
          embeddingModel: settings.cloudEmbeddingModel,
          fetchFn: deps?.fetchFn,
        })
      : null;

    this.local = new LocalOllamaProvider({
      baseUrl: settings.ollamaBaseUrl,
      visionModel: settings.ollamaVisionModel,
      textModel: settings.ollamaTextModel,
      embedModel: settings.ollamaEmbedModel,
      fetchFn: deps?.fetchFn,
    });
    this.ocrRunner = deps?.ocrRunner;
  }

  async getHealth(isOnline = true): Promise<AIHealthStatus> {
    const ollama = await this.local.checkHealth();
    return {
      online: isOnline,
      cloudConfigured: Boolean(this.cloud),
      ollamaReachable: ollama.reachable,
      ollamaModels: ollama.models,
      hasOllamaVision: ollama.hasVision,
      hasOllamaText: ollama.hasText,
      hasOllamaEmbed: ollama.hasEmbed,
    };
  }

  async processCapture(input: OrchestrateInput): Promise<OrchestrateOutput> {
    const online = input.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine : true);
    const hasImage = Boolean(input.imageBase64);

    // 1. Online Cloud Multimodal Path
    if (online && this.cloud && !this.settings.preferOffline) {
      try {
        const analysis = await this.cloud.analyze({
          type: input.type,
          titleHint: input.titleHint,
          textContent: input.textContent,
          sourceUrl: input.sourceUrl,
          hasImage,
          imageBase64: input.imageBase64,
          imageMimeType: input.imageMimeType,
          existingNotebooks: input.existingNotebooks,
        });

        const searchable = buildSearchableCaptureText({
          title: analysis.title,
          summary: analysis.summary,
          visual_explanation: analysis.visual_explanation,
          extracted_text: analysis.ocr_text ?? input.textContent ?? null,
          raw_content: input.textContent ?? null,
          key_concepts: analysis.key_concepts,
          source_url: input.sourceUrl ?? null,
        });

        const embedding = await this.cloud.embed(searchable).catch(() => null);

        // Chunk long webpage/article text for granular semantic recall
        const chunkTexts =
          input.textContent && input.textContent.length > 1600
            ? chunkText(input.textContent).slice(0, 12)
            : [];

        const chunks: Array<{ chunk_index: number; content: string; embedding: number[] }> = [];
        for (let i = 0; i < chunkTexts.length; i++) {
          const content = chunkTexts[i]!;
          const vec = await this.cloud.embed(content).catch(() => []);
          if (vec.length > 0) {
            chunks.push({ chunk_index: i, content, embedding: vec });
          }
        }

        return {
          analysis,
          providerUsed: 'cloud',
          needsVisualAnalysis: false,
          embedding,
          localEmbedding: null,
          chunks,
        };
      } catch {
        // Fall through to local offline LLM
      }
    }

    // 2. Offline Local Ollama LLM Path
    const ollamaHealth = await this.local.checkHealth();
    const canHandleImageLocally = !hasImage || ollamaHealth.hasVision;
    if (ollamaHealth.reachable && ollamaHealth.hasText && canHandleImageLocally) {
      try {
        const visionOverride = ollamaHealth.models.find((m) =>
          /vision|vl|llava|minicpm-v|moondream/i.test(m)
        );
        const analysis = await this.local.analyze(
          {
            type: input.type,
            titleHint: input.titleHint,
            textContent: input.textContent,
            sourceUrl: input.sourceUrl,
            hasImage,
            imageBase64: input.imageBase64,
            imageMimeType: input.imageMimeType,
            existingNotebooks: input.existingNotebooks,
          },
          { vision: visionOverride }
        );

        const searchable = buildSearchableCaptureText({
          title: analysis.title,
          summary: analysis.summary,
          visual_explanation: analysis.visual_explanation,
          extracted_text: analysis.ocr_text ?? input.textContent ?? null,
          raw_content: input.textContent ?? null,
          key_concepts: analysis.key_concepts,
          source_url: input.sourceUrl ?? null,
        });

        const localEmbedding = ollamaHealth.hasEmbed
          ? await this.local.embed(searchable).catch(() => null)
          : null;

        return {
          analysis,
          providerUsed: 'local',
          needsVisualAnalysis: false,
          embedding: null,
          localEmbedding,
          chunks: [],
        };
      } catch {
        // Fall through to degraded heuristic + Tesseract fallback
      }
    }

    // 3. Degraded Heuristic + Tesseract OCR Safety Net
    const fallback = await runHeuristicFallback({
      type: input.type,
      titleHint: input.titleHint,
      textContent: input.textContent,
      sourceUrl: input.sourceUrl,
      imageBase64: input.imageBase64,
      existingNotebooks: input.existingNotebooks,
      ocrRunner: this.ocrRunner,
    });

    return {
      analysis: fallback.analysis,
      providerUsed: 'fallback',
      needsVisualAnalysis: fallback.needsVisualAnalysis,
      embedding: null,
      localEmbedding: null,
      chunks: [],
    };
  }

  async embedQuery(query: string, isOnline = true): Promise<{
    cloudEmbedding: number[] | null;
    localEmbedding: number[] | null;
  }> {
    if (isOnline && this.cloud && !this.settings.preferOffline) {
      try {
        const cloudEmbedding = await this.cloud.embed(query);
        return { cloudEmbedding, localEmbedding: null };
      } catch {
        // Fallback to local embedding
      }
    }

    const ollamaHealth = await this.local.checkHealth();
    if (ollamaHealth.reachable && ollamaHealth.hasEmbed) {
      try {
        const localEmbedding = await this.local.embed(query);
        return { cloudEmbedding: null, localEmbedding };
      } catch {
        // Ignore
      }
    }

    return { cloudEmbedding: null, localEmbedding: null };
  }
}

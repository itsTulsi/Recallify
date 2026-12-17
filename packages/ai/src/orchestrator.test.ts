import { describe, expect, it, vi } from 'vitest';
import { AIOrchestrator, parseAIAnalysisResponse } from './index';

describe('parseAIAnalysisResponse', () => {
  it('extracts JSON wrapped in markdown fences and prose', () => {
    const raw = `Here is the analysis:\n\`\`\`json\n{
      "title": "Microservice Event Bus",
      "summary": "Diagram showing Kafka routing events between services.",
      "visual_explanation": "Boxes represent Producer, Kafka Topic, and Consumer Workers connected by arrows.",
      "ocr_text": "OrderService -> Kafka -> BillingWorker",
      "key_concepts": ["Kafka", "Microservices"],
      "suggested_notebook": "Engineering"
    }\n\`\`\``;

    const parsed = parseAIAnalysisResponse(raw);
    expect(parsed.title).toBe('Microservice Event Bus');
    expect(parsed.visual_explanation).toContain('Producer, Kafka Topic');
    expect(parsed.ocr_text).toBe('OrderService -> Kafka -> BillingWorker');
  });

  it('repairs unescaped LaTeX backslashes and preserves already-escaped LaTeX', () => {
    const raw = String.raw`{
      "title": "Gradient Descent Error",
      "summary": "Uses $\theta_{t+1} = \\theta_t - \eta \nabla L + \frac{1}{2}\beta$.\n### Troubleshooting & Fix Suggestions\n- Reduce learning rate $\eta$.",
      "visual_explanation": null,
      "ocr_text": null,
      "key_concepts": ["Optimization"],
      "suggested_notebook": "Research"
    }`;

    const parsed = parseAIAnalysisResponse(raw);
    expect(parsed.summary).toContain('### Troubleshooting & Fix Suggestions');
    expect(parsed.summary).toContain('\\theta_{t+1}');
    expect(parsed.summary).toContain('\\theta_t');
    expect(parsed.summary).toContain('\\nabla L');
    expect(parsed.summary).toContain('\\frac{1}{2}');
    expect(parsed.summary).toContain('\\beta');
  });
});

describe('AIOrchestrator hybrid routing', () => {
  it('uses Cloud Gemini multimodal analysis & embeddings when online', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes(':generateContent')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: 'Transformer Attention Architecture',
                        summary: 'Explains scaled dot-product attention and multi-head projections.',
                        visual_explanation:
                          'The diagram illustrates Q, K, V linear projections feeding into Scaled Dot-Product Attention blocks.',
                        ocr_text: 'Query Key Value Softmax MatMul',
                        key_concepts: ['Transformers', 'Attention', 'Deep Learning'],
                        suggested_notebook: 'Research',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }

      if (url.includes(':embedContent')) {
        return new Response(
          JSON.stringify({
            embedding: { values: Array.from({ length: 768 }, (_, i) => (i === 0 ? 0.9 : 0.01)) },
          }),
          { status: 200 }
        );
      }

      return new Response('Not found', { status: 404 });
    });

    const orchestrator = new AIOrchestrator(
      {
        cloudApiKey: 'test-key',
        ollamaBaseUrl: 'http://localhost:11434',
        ollamaVisionModel: 'qwen2.5vl:3b',
        ollamaTextModel: 'qwen2.5vl:3b',
        ollamaEmbedModel: 'all-minilm',
        enableOfflineLocalAI: true,
      },
      { fetchFn: mockFetch as typeof fetch }
    );

    const result = await orchestrator.processCapture({
      type: 'screenshot',
      imageBase64: 'ZmFrZS1pbWFnZS1ieXRlcw==',
      imageMimeType: 'image/png',
      existingNotebooks: ['General', 'Research'],
      isOnline: true,
    });

    expect(result.providerUsed).toBe('cloud');
    expect(result.needsVisualAnalysis).toBe(false);
    expect(result.analysis.visual_explanation).toContain('Scaled Dot-Product Attention');
    expect(result.analysis.ocr_text).toBe('Query Key Value Softmax MatMul');
    expect(result.embedding).toHaveLength(768);
  });

  it('uses Power-User Local Ollama Vision LLM when enableOfflineLocalAI is enabled and offline', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/tags')) {
        return new Response(
          JSON.stringify({
            models: [
              { name: 'qwen2.5vl:7b' },
              { name: 'llama3.2:latest' },
              { name: 'nomic-embed-text:latest' },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/chat')) {
        return new Response(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                title: 'Offline Flowchart Capture',
                summary: 'Local vision model analyzed the workflow screenshot.',
                visual_explanation: 'A three-step authentication sequence diagram.',
                ocr_text: 'Client -> AuthServer -> Token',
                key_concepts: ['Auth', 'OAuth2'],
                suggested_notebook: 'Engineering',
              }),
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/embed')) {
        return new Response(
          JSON.stringify({
            embeddings: [[0.12, 0.34, 0.56]],
          }),
          { status: 200 }
        );
      }
      return new Response('err', { status: 500 });
    });

    const orchestrator = new AIOrchestrator(
      {
        cloudApiKey: 'test-key',
        ollamaBaseUrl: 'http://localhost:11434',
        ollamaVisionModel: 'qwen2.5vl:3b',
        ollamaTextModel: 'qwen2.5vl:3b',
        ollamaEmbedModel: 'all-minilm',
        enableOfflineLocalAI: true,
      },
      { fetchFn: mockFetch as typeof fetch }
    );

    const result = await orchestrator.processCapture({
      type: 'screenshot',
      imageBase64: 'ZmFrZQ==',
      existingNotebooks: ['Engineering', 'General'],
      isOnline: false,
    });

    expect(result.providerUsed).toBe('local');
    expect(result.needsVisualAnalysis).toBe(false);
    expect(result.analysis.visual_explanation).toContain('authentication sequence diagram');
    expect(result.localEmbedding).toEqual([0.12, 0.34, 0.56]);
  });

  it('queues offline screenshots for auto-upgrade by default without calling Ollama', async () => {
    const mockFetch = vi.fn(async () => {
      throw new Error('Should not probe Ollama when enableOfflineLocalAI is false');
    });
    const mockOcr = vi.fn(async () => 'Postgres pgvector HNSW index benchmark');

    const orchestrator = new AIOrchestrator(
      {
        ollamaBaseUrl: 'http://localhost:11434',
        ollamaVisionModel: 'qwen2.5vl:3b',
        ollamaTextModel: 'qwen2.5vl:3b',
        ollamaEmbedModel: 'all-minilm',
        enableOfflineLocalAI: false,
      },
      { fetchFn: mockFetch as typeof fetch, ocrRunner: mockOcr }
    );

    const result = await orchestrator.processCapture({
      type: 'screenshot',
      imageBase64: 'ZmFrZQ==',
      sourceUrl: 'https://github.com/pgvector/pgvector',
      existingNotebooks: ['Engineering', 'General'],
      isOnline: false,
    });

    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.providerUsed).toBe('fallback');
    expect(result.needsVisualAnalysis).toBe(true);
    expect(result.analysis.ocr_text).toBe('Postgres pgvector HNSW index benchmark');
    expect(result.analysis.suggested_notebook).toBe('Engineering');
  });
});

import { describe, expect, it } from 'vitest';
import {
  AIAnalysisResultSchema,
  buildSearchableCaptureText,
  chunkText,
  cosineSimilarity,
  extractDomain,
} from './index';

describe('shared utils and schemas', () => {
  it('extracts clean domain without www', () => {
    expect(extractDomain('https://www.example.com/articles/123?ref=x')).toBe('example.com');
    expect(extractDomain('https://docs.anthropic.com/en/home')).toBe('docs.anthropic.com');
    expect(extractDomain('not-a-url')).toBeNull();
    expect(extractDomain(null)).toBeNull();
  });

  it('builds searchable text including visual explanation and OCR text', () => {
    const text = buildSearchableCaptureText({
      title: 'System Architecture Diagram',
      summary: 'Shows an event-driven microservice flow.',
      visual_explanation: 'A flowchart connecting API Gateway to Kafka and Worker nodes.',
      extracted_text: 'API Gateway -> Kafka -> Worker',
      raw_content: null,
      key_concepts: ['Architecture', 'Kafka'],
      source_url: 'https://example.com/arch',
    });

    expect(text).toContain('Visual Explanation: A flowchart connecting API Gateway');
    expect(text).toContain('Extracted Text: API Gateway -> Kafka -> Worker');
    expect(text).toContain('Concepts: Architecture, Kafka');
  });

  it('chunks long text with overlap', () => {
    const para = 'Sentence one about personal knowledge graphs. '.repeat(40);
    const chunks = chunkText(para, 300, 50);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[0]!.length).toBeLessThanOrEqual(310);
  });

  it('computes cosine similarity accurately', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0);
    expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
  });

  it('validates AI analysis output schema', () => {
    const parsed = AIAnalysisResultSchema.parse({
      title: 'Postgres HNSW Index Notes',
      summary: 'Explains how HNSW approximates nearest neighbors in pgvector.',
      visual_explanation: 'Graph showing multi-layer skip-list navigation.',
      ocr_text: 'CREATE INDEX ON items USING hnsw (embedding vector_cosine_ops);',
      key_concepts: ['pgvector', 'HNSW', 'Vector Search'],
      suggested_notebook: 'Databases',
    });
    expect(parsed.suggested_notebook).toBe('Databases');
  });
});

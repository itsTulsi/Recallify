import { describe, expect, it } from 'vitest';
import {
  AIAnalysisResultSchema,
  buildSearchableCaptureText,
  chunkText,
  cosineSimilarity,
  dateFilterToBounds,
  extractDomain,
  isTimestampInDateBounds,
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

  it('filters timestamps by a particular date or between two dates', () => {
    const singleBounds = dateFilterToBounds({
      mode: 'single',
      date: '2026-12-12',
      fromDate: '',
      toDate: '',
    });
    const midday = new Date(2026, 11, 12, 14, 30, 0).toISOString();
    const prevDay = new Date(2026, 11, 11, 23, 59, 0).toISOString();
    expect(isTimestampInDateBounds(midday, singleBounds)).toBe(true);
    expect(isTimestampInDateBounds(prevDay, singleBounds)).toBe(false);

    const rangeBounds = dateFilterToBounds({
      mode: 'range',
      date: '',
      fromDate: '2026-12-10',
      toDate: '2026-12-12',
    });
    expect(isTimestampInDateBounds(prevDay, rangeBounds)).toBe(true);
    expect(isTimestampInDateBounds(midday, rangeBounds)).toBe(true);
    expect(
      isTimestampInDateBounds(new Date(2026, 11, 13, 0, 1, 0).toISOString(), rangeBounds)
    ).toBe(false);
  });
});

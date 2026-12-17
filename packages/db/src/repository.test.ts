import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  getScreenshotApiUrl,
  hashPassword,
  hybridSearchCaptures,
  isDatabaseConfigured,
  pickNotebookColor,
  signAuthToken,
  toSqlVector,
  verifyAuthToken,
  verifyPassword,
} from './index';

describe('db package (PostgreSQL + pgvector + JWT auth)', () => {
  it('checks DATABASE_URL configuration', () => {
    const prev = process.env.DATABASE_URL;
    process.env.DATABASE_URL = '';
    expect(isDatabaseConfigured()).toBe(false);

    process.env.DATABASE_URL = 'postgresql://recallify:recallify_dev@localhost:5432/recallify';
    expect(isDatabaseConfigured()).toBe(true);
    process.env.DATABASE_URL = prev;
  });

  it('hashes and verifies passwords via scrypt', async () => {
    const hash = await hashPassword('super-secret-password');
    expect(hash).toContain(':');
    expect(await verifyPassword('super-secret-password', hash)).toBe(true);
    expect(await verifyPassword('wrong-password', hash)).toBe(false);
  });

  it('signs and verifies JWT session tokens', async () => {
    process.env.AUTH_JWT_SECRET = 'test-jwt-secret-32-chars-minimum-ok';
    const token = await signAuthToken({ userId: 'user-123', email: 'alex@example.com' });
    const verified = await verifyAuthToken(token);
    expect(verified).toEqual({ userId: 'user-123', email: 'alex@example.com' });
    expect(await verifyAuthToken(`${token}corrupted`)).toBeNull();
  });

  it('formats pgvector literals and notebook colors cleanly', () => {
    expect(toSqlVector([0.1, 0.2, 0.3])).toBe('[0.1,0.2,0.3]');
    expect(toSqlVector(null)).toBeNull();
    expect(pickNotebookColor('Engineering')).toBe(pickNotebookColor('Engineering'));
    expect(getScreenshotApiUrl(path.posix.join('user-1', 'cap-1.png'))).toBe(
      '/api/screenshots/user-1/cap-1.png'
    );
  });

  it('queries match_captures function with user_id scoping and vector literal', async () => {
    const query = vi.fn(async () => ({
      rows: [
        {
          id: 'cap-1',
          user_id: 'user-1',
          notebook_id: 'nb-1',
          type: 'screenshot',
          title: 'HNSW Index',
          raw_content: null,
          extracted_text: 'CREATE INDEX',
          visual_explanation: 'Vector graph diagram',
          summary: 'Shows HNSW layers',
          key_concepts: ['pgvector'],
          source_url: null,
          source_domain: null,
          screenshot_path: 'user-1/cap-1.png',
          captured_at: '2026-12-11T00:00:00Z',
          ai_provider: 'cloud',
          needs_visual_analysis: false,
          processing_status: 'completed',
          created_at: '2026-12-11T00:00:00Z',
          updated_at: '2026-12-11T00:00:00Z',
          score: 0.91,
          match_source: 'hybrid',
          matched_snippet: 'Shows HNSW layers',
        },
      ],
    }));

    const results = await hybridSearchCaptures(
      'user-1',
      {
        queryText: 'vector graph',
        queryEmbedding: [0.1, 0.2],
        filters: { limit: 10 },
      },
      { query } as never
    );

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('public.match_captures'),
      ['user-1', 'vector graph', '[0.1,0.2]', 10, null, null, null, null, null]
    );
    expect(results).toHaveLength(1);
    expect(results[0]?.score).toBe(0.91);
    expect(results[0]?.capture.screenshot_url).toBe('/api/screenshots/user-1/cap-1.png');
  });
});

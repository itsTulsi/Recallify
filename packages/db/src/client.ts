import { Pool } from 'pg';

let sharedPool: Pool | null = null;

export function getDatabaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL;
}

export function isDatabaseConfigured(): boolean {
  const url = getDatabaseUrl();
  return Boolean(url && url.trim().length > 0 && !url.includes('your-project-id'));
}

export function getPool(): Pool {
  if (sharedPool) return sharedPool;
  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured.');
  }
  const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);
  const useSsl = !isLocal && process.env.PGSSL !== 'disable';
  sharedPool = new Pool({
    connectionString,
    max: 10,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  return sharedPool;
}

/**
 * Formats a numeric vector array into PostgreSQL pgvector literal syntax `[a,b,c]`.
 */
export function toSqlVector(embedding: number[] | null | undefined): string | null {
  if (!embedding || embedding.length === 0) return null;
  return `[${embedding.join(',')}]`;
}

export async function checkDatabaseHealth(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  try {
    const pool = getPool();
    await pool.query('select 1');
    return true;
  } catch {
    return false;
  }
}

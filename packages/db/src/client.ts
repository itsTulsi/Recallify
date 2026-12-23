import dns from 'node:dns';
import net from 'node:net';
import { Pool } from 'pg';
import { INITIAL_SCHEMA_SQL } from './schema';

let sharedPool: Pool | null = null;
let schemaReadyPromise: Promise<void> | null = null;

function createResilientSocket(): net.Socket {
  const sock = new net.Socket();
  const origConnect = sock.connect.bind(sock);

  sock.connect = function patchedConnect(...args: unknown[]): net.Socket {
    const [port, host, ...rest] = args;
    if (typeof port === 'number' && typeof host === 'string' && !net.isIP(host)) {
      dns.lookup(host, { family: 4 }, (err, addr) => {
        if (!err && addr) {
          (origConnect as (...a: unknown[]) => net.Socket)(port, addr, ...rest);
          return;
        }
        const resolver = new dns.Resolver();
        resolver.setServers(['1.1.1.1', '8.8.8.8']);
        resolver.resolve4(host, (rErr, addrs) => {
          const target = !rErr && addrs && addrs.length > 0 ? addrs[0]! : host;
          (origConnect as (...a: unknown[]) => net.Socket)(port, target, ...rest);
        });
      });
      return sock;
    }
    return (origConnect as (...a: unknown[]) => net.Socket)(...args);
  } as typeof sock.connect;

  return sock;
}

export function getDatabaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL;
}

export function isDatabaseConfigured(): boolean {
  const url = getDatabaseUrl();
  return Boolean(url && url.trim().length > 0 && !url.includes('your-project-id'));
}

function createPoolForUrl(connectionString: string, max = 10): Pool {
  const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);
  const useSsl = !isLocal && process.env.PGSSL !== 'disable';
  return new Pool({
    connectionString,
    max,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    ...(!isLocal ? { stream: () => createResilientSocket() } : {}),
  });
}

export function getPool(): Pool {
  if (sharedPool) return sharedPool;
  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured.');
  }
  sharedPool = createPoolForUrl(connectionString, 10);
  return sharedPool;
}

/**
 * Ensures the PostgreSQL tables, pgvector extension, triggers, and match_captures RPC exist.
 * Safe and idempotent on cold starts for newly provisioned Neon/Postgres databases.
 */
export async function ensureDatabaseSchema(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const ddlUrl =
        process.env.DATABASE_URL_UNPOOLED ||
        process.env.POSTGRES_URL_NON_POOLING ||
        getDatabaseUrl()!;
      const pool = ddlUrl === getDatabaseUrl() ? getPool() : createPoolForUrl(ddlUrl, 1);
      const shouldEndPool = pool !== getPool();
      try {
        const check = await pool.query<{
          users_tbl: string | null;
          captures_tbl: string | null;
          match_fn: string | null;
          reset_tbl: string | null;
          rate_tbl: string | null;
          flash_tbl: string | null;
          share_col: string | null;
          regions_col: string | null;
        }>(
          `select
             to_regclass('public.users')::text as users_tbl,
             to_regclass('public.captures')::text as captures_tbl,
             to_regproc('public.match_captures')::text as match_fn,
             to_regclass('public.password_reset_tokens')::text as reset_tbl,
             to_regclass('public.ai_rate_limits')::text as rate_tbl,
             to_regclass('public.flashcards')::text as flash_tbl,
             (
               select column_name::text
               from information_schema.columns
               where table_schema = 'public' and table_name = 'notebooks' and column_name = 'share_slug'
               limit 1
             ) as share_col,
             (
               select column_name::text
               from information_schema.columns
               where table_schema = 'public' and table_name = 'captures' and column_name = 'visual_regions'
               limit 1
             ) as regions_col`
        );
        const row = check.rows[0];
        if (
          row?.users_tbl &&
          row.captures_tbl &&
          row.match_fn &&
          row.reset_tbl &&
          row.rate_tbl &&
          row.flash_tbl &&
          row.share_col &&
          row.regions_col
        ) {
          return;
        }
        await pool.query(INITIAL_SCHEMA_SQL);
      } catch (err) {
        schemaReadyPromise = null;
        throw err;
      } finally {
        if (shouldEndPool) {
          await pool.end().catch(() => undefined);
        }
      }
    })();
  }
  return schemaReadyPromise;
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
    await ensureDatabaseSchema();
    const pool = getPool();
    await pool.query('select 1');
    return true;
  } catch {
    return false;
  }
}

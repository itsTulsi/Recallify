import { NextResponse } from 'next/server';
import { ensureDatabaseSchema, getPool, isDatabaseConfigured } from '@recallify/db';
import type { AuthContext } from './auth-helpers';

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'local-client';
}

export async function consumeRateLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
}): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  const now = Date.now();
  const nextResetIso = new Date(now + params.windowMs).toISOString();

  if (isDatabaseConfigured()) {
    try {
      await ensureDatabaseSchema();
      const pool = getPool();
      const { rows } = await pool.query<{ count: number; reset_at: string }>(
        `insert into public.ai_rate_limits (bucket_key, count, reset_at)
         values ($1, 1, $2::timestamptz)
         on conflict (bucket_key) do update set
           count = case
             when public.ai_rate_limits.reset_at <= now() then 1
             else public.ai_rate_limits.count + 1
           end,
           reset_at = case
             when public.ai_rate_limits.reset_at <= now() then $2::timestamptz
             else public.ai_rate_limits.reset_at
           end
         returning count, reset_at`,
        [params.key, nextResetIso]
      );
      const row = rows[0];
      if (row) {
        const resetMs = new Date(row.reset_at).getTime();
        const retryAfterSec = Math.max(1, Math.ceil((resetMs - now) / 1000));
        return {
          allowed: row.count <= params.limit,
          remaining: Math.max(0, params.limit - row.count),
          retryAfterSec,
        };
      }
    } catch {
      // Fall back cleanly to in-memory limiter if DB is briefly unreachable
    }
  }

  const existing = memoryBuckets.get(params.key);
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(params.key, { count: 1, resetAt: now + params.windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, params.limit - 1),
      retryAfterSec: Math.ceil(params.windowMs / 1000),
    };
  }

  existing.count += 1;
  const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  return {
    allowed: existing.count <= params.limit,
    remaining: Math.max(0, params.limit - existing.count),
    retryAfterSec,
  };
}

/**
 * Protects host Gemini quota against heavy unauthenticated guest usage.
 * Signed-in users receive higher fair-use limits; users supplying their own API key bypass guest caps.
 */
export async function enforceAIRateLimit(
  request: Request,
  auth: AuthContext | null,
  options?: { hasCustomApiKey?: boolean; preferLocal?: boolean; scope?: string }
): Promise<NextResponse | null> {
  if (options?.hasCustomApiKey || options?.preferLocal) {
    return null;
  }

  const scope = options?.scope ?? 'ai';

  if (auth) {
    const userRes = await consumeRateLimit({
      key: `user:${scope}:${auth.userId}:1h`,
      limit: 120,
      windowMs: 60 * 60 * 1000,
    });
    if (!userRes.allowed) {
      return NextResponse.json(
        {
          error: `Hourly AI limit reached (${userRes.retryAfterSec}s cooldown). Try again shortly.`,
          code: 'RATE_LIMITED',
          retryAfterSec: userRes.retryAfterSec,
        },
        { status: 429, headers: { 'Retry-After': String(userRes.retryAfterSec) } }
      );
    }
    return null;
  }

  const ip = getClientIp(request);
  const hourly = await consumeRateLimit({
    key: `guest:${scope}:${ip}:1h`,
    limit: 10,
    windowMs: 60 * 60 * 1000,
  });

  if (!hourly.allowed) {
    return NextResponse.json(
      {
        error:
          'Guest AI limit reached (10 free AI requests per hour). Sign in for higher limits or try again shortly.',
        code: 'RATE_LIMITED',
        retryAfterSec: hourly.retryAfterSec,
      },
      { status: 429, headers: { 'Retry-After': String(hourly.retryAfterSec) } }
    );
  }

  const daily = await consumeRateLimit({
    key: `guest:${scope}:${ip}:24h`,
    limit: 25,
    windowMs: 24 * 60 * 60 * 1000,
  });

  if (!daily.allowed) {
    return NextResponse.json(
      {
        error:
          'Daily guest AI quota reached (25 free AI requests per day). Sign in to continue with your account.',
        code: 'RATE_LIMITED',
        retryAfterSec: daily.retryAfterSec,
      },
      { status: 429, headers: { 'Retry-After': String(daily.retryAfterSec) } }
    );
  }

  return null;
}

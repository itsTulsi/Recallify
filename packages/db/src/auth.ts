import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { SignJWT, jwtVerify } from 'jose';
import type { Pool } from 'pg';
import { getPool } from './client';

const scryptAsync = promisify(scrypt);

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
}

export interface AuthTokenPayload {
  userId: string;
  email: string;
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.AUTH_JWT_SECRET || 'recallify-dev-jwt-secret-change-in-production';
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [salt, hexKey] = storedHash.split(':');
  if (!salt || !hexKey) return false;
  const expected = Buffer.from(hexKey, 'hex');
  const actual = (await scryptAsync(password, salt, 64)) as Buffer;
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export async function signAuthToken(payload: AuthTokenPayload): Promise<string> {
  return new SignJWT({ email: payload.email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(getJwtSecret());
}

export async function verifyAuthToken(token: string): Promise<AuthTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (!payload.sub || typeof payload.email !== 'string') return null;
    return { userId: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

export async function registerUser(
  params: { email: string; password: string; name?: string | null },
  pool: Pool = getPool()
): Promise<{ user: AuthUser; token: string }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const passwordHash = await hashPassword(params.password);

  const { rows } = await pool.query<AuthUser>(
    `insert into public.users (email, password_hash, name)
     values ($1, $2, $3)
     returning id, email, name`,
    [normalizedEmail, passwordHash, params.name ?? null]
  );

  const user = rows[0];
  if (!user) throw new Error('Failed to create user.');
  const token = await signAuthToken({ userId: user.id, email: user.email });
  return { user, token };
}

export async function loginUser(
  params: { email: string; password: string },
  pool: Pool = getPool()
): Promise<{ user: AuthUser; token: string } | null> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const { rows } = await pool.query<AuthUser & { password_hash: string }>(
    `select id, email, name, password_hash
     from public.users
     where lower(email) = $1
     limit 1`,
    [normalizedEmail]
  );

  const row = rows[0];
  if (!row) return null;

  const valid = await verifyPassword(params.password, row.password_hash);
  if (!valid) return null;

  const user: AuthUser = { id: row.id, email: row.email, name: row.name };
  const token = await signAuthToken({ userId: user.id, email: user.email });
  return { user, token };
}

export async function getUserById(
  userId: string,
  pool: Pool = getPool()
): Promise<AuthUser | null> {
  const { rows } = await pool.query<AuthUser>(
    `select id, email, name from public.users where id = $1 limit 1`,
    [userId]
  );
  return rows[0] ?? null;
}

function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export async function upsertGoogleUser(
  params: { email: string; name?: string | null; googleSub: string },
  pool: Pool = getPool()
): Promise<{ user: AuthUser; token: string }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const existing = await pool.query<AuthUser>(
    `select id, email, name from public.users where lower(email) = $1 limit 1`,
    [normalizedEmail]
  );

  let user = existing.rows[0];
  if (user) {
    await pool.query(
      `update public.users
       set google_sub = coalesce(google_sub, $1),
           name = coalesce(name, $2)
       where id = $3`,
      [params.googleSub, params.name ?? null, user.id]
    );
  } else {
    const unusableHash = await hashPassword(randomBytes(32).toString('hex'));
    const inserted = await pool.query<AuthUser>(
      `insert into public.users (email, password_hash, name, auth_provider, google_sub)
       values ($1, $2, $3, 'google', $4)
       returning id, email, name`,
      [normalizedEmail, unusableHash, params.name ?? null, params.googleSub]
    );
    user = inserted.rows[0];
  }

  if (!user) throw new Error('Failed to sign in with Google.');
  const token = await signAuthToken({ userId: user.id, email: user.email });
  return { user, token };
}

export async function createPasswordResetToken(
  email: string,
  pool: Pool = getPool()
): Promise<{ rawToken: string; user: AuthUser } | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const { rows } = await pool.query<AuthUser>(
    `select id, email, name from public.users where lower(email) = $1 limit 1`,
    [normalizedEmail]
  );
  const user = rows[0];
  if (!user) return null;

  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  await pool.query(
    `insert into public.password_reset_tokens (user_id, token_hash, expires_at)
     values ($1, $2, $3)`,
    [user.id, tokenHash, expiresAt]
  );

  return { rawToken, user };
}

export async function resetPasswordWithToken(
  rawToken: string,
  newPassword: string,
  pool: Pool = getPool()
): Promise<boolean> {
  const tokenHash = sha256Hex(rawToken.trim());
  const { rows } = await pool.query<{ id: string; user_id: string }>(
    `select id, user_id
     from public.password_reset_tokens
     where token_hash = $1
       and used_at is null
       and expires_at > now()
     limit 1`,
    [tokenHash]
  );
  const row = rows[0];
  if (!row) return false;

  const nextHash = await hashPassword(newPassword);
  await pool.query(
    `update public.users set password_hash = $1, auth_provider = 'password' where id = $2`,
    [nextHash, row.user_id]
  );
  await pool.query(`update public.password_reset_tokens set used_at = now() where id = $1`, [row.id]);
  return true;
}

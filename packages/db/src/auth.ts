import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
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

import { ensureDatabaseSchema, isDatabaseConfigured, verifyAuthToken } from '@recallify/db';
import type { NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'recallify_session';

export interface AuthContext {
  userId: string;
  email: string;
  token: string;
}

function extractCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

/**
 * Extracts and verifies the JWT from either the Authorization Bearer header
 * (used by the Chrome Extension) or the HTTP-only session cookie (used by the Web App).
 */
export async function getAuthContext(request: Request): Promise<AuthContext | null> {
  if (!isDatabaseConfigured()) return null;

  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  let token: string | null = null;

  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  } else {
    token = extractCookieValue(request.headers.get('cookie'), SESSION_COOKIE_NAME);
  }

  if (!token) return null;

  const payload = await verifyAuthToken(token);
  if (!payload) return null;

  await ensureDatabaseSchema();
  return { userId: payload.userId, email: payload.email, token };
}

export function attachSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
    secure: process.env.NODE_ENV === 'production',
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

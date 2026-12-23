import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { ensureDatabaseSchema, isDatabaseConfigured, upsertGoogleUser } from '@recallify/db';
import { attachSessionCookie } from '@/lib/auth-helpers';
import { GOOGLE_OAUTH_STATE_COOKIE } from '../route';

function extractCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export async function GET(request: Request) {
  const reqUrl = new URL(request.url);
  const origin = process.env.NEXT_PUBLIC_APP_URL || reqUrl.origin;
  const fail = (msg: string) =>
    NextResponse.redirect(`${origin}/?auth_error=${encodeURIComponent(msg)}`);

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret || !isDatabaseConfigured()) {
    return fail('Google sign-in is unavailable.');
  }

  const code = reqUrl.searchParams.get('code');
  const state = reqUrl.searchParams.get('state');
  const savedState = extractCookie(request.headers.get('cookie'), GOOGLE_OAUTH_STATE_COOKIE);

  if (!code || !state || !savedState || state !== savedState) {
    return fail('Google sign-in session expired. Please try again.');
  }

  try {
    const redirectUri = `${origin.replace(/\/$/, '')}/api/auth/google/callback`;
    const tokenRes = await ipv4Fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });

    if (!tokenRes.ok) {
      return fail('Could not verify Google login token.');
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return fail('Google did not return an access token.');
    }

    const userRes = await ipv4Fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!userRes.ok) {
      return fail('Could not read your Google profile.');
    }

    const profile = (await userRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      email_verified?: boolean;
    };

    if (!profile.sub || !profile.email || profile.email_verified === false) {
      return fail('A verified Google email address is required.');
    }

    await ensureDatabaseSchema();
    const { token } = await upsertGoogleUser({
      email: profile.email,
      name: profile.name ?? null,
      googleSub: profile.sub,
    });

    const response = NextResponse.redirect(`${origin}/`);
    attachSessionCookie(response, token);
    response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, '', { path: '/', maxAge: 0 });
    return response;
  } catch {
    return fail('Google sign-in failed unexpectedly.');
  }
}

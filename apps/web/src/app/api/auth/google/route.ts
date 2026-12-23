import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';

export const GOOGLE_OAUTH_STATE_COOKIE = 'recallify_google_state';

export async function GET(request: Request) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(`${origin}/?auth_error=${encodeURIComponent('Google sign-in is not configured on this server yet.')}`);
  }

  const state = randomBytes(24).toString('hex');
  const redirectUri = `${origin.replace(/\/$/, '')}/api/auth/google/callback`;

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'select_account');

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
    secure: process.env.NODE_ENV === 'production',
  });
  return res;
}

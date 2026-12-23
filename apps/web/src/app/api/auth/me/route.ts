import { NextResponse } from 'next/server';
import { getUserById, isDatabaseConfigured } from '@recallify/db';
import { getAuthContext } from '@/lib/auth-helpers';

export async function GET(request: Request) {
  const googleConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  const emailResetConfigured = Boolean(process.env.RESEND_API_KEY);

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      dbConfigured: false,
      googleConfigured,
      emailResetConfigured,
      user: null,
      token: null,
    });
  }

  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({
      dbConfigured: true,
      googleConfigured,
      emailResetConfigured,
      user: null,
      token: null,
    });
  }

  try {
    const user = await getUserById(auth.userId);
    if (!user) {
      return NextResponse.json({
        dbConfigured: true,
        googleConfigured,
        emailResetConfigured,
        user: null,
        token: null,
      });
    }
    return NextResponse.json({
      dbConfigured: true,
      googleConfigured,
      emailResetConfigured,
      user,
      token: auth.token,
    });
  } catch {
    return NextResponse.json({
      dbConfigured: true,
      googleConfigured,
      emailResetConfigured,
      user: null,
      token: null,
    });
  }
}

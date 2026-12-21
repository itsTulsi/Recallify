import { NextResponse } from 'next/server';
import { ensureDatabaseSchema, isDatabaseConfigured, loginUser } from '@recallify/db';
import { z } from 'zod';
import { attachSessionCookie, formatAuthError } from '@/lib/auth-helpers';

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'PostgreSQL DATABASE_URL is not configured.' },
      { status: 503 }
    );
  }

  try {
    await ensureDatabaseSchema();
    const body = await request.json();
    const input = LoginSchema.parse(body);
    const result = await loginUser(input);

    if (!result) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    const response = NextResponse.json({ user: result.user, token: result.token });
    attachSessionCookie(response, result.token);
    return response;
  } catch (err) {
    const { message, status } = formatAuthError(err, 'Sign in failed');
    return NextResponse.json({ error: message }, { status });
  }
}

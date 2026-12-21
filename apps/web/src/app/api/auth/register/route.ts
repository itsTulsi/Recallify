import { NextResponse } from 'next/server';
import { ensureDatabaseSchema, isDatabaseConfigured, registerUser } from '@recallify/db';
import { z } from 'zod';
import { attachSessionCookie, formatAuthError } from '@/lib/auth-helpers';

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
  name: z.string().max(100).optional(),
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
    const input = RegisterSchema.parse(body);
    const { user, token } = await registerUser(input);

    const response = NextResponse.json({ user, token }, { status: 201 });
    attachSessionCookie(response, token);
    return response;
  } catch (err) {
    const { message, status } = formatAuthError(err, 'Registration failed');
    return NextResponse.json({ error: message }, { status });
  }
}

import { NextResponse } from 'next/server';
import { getUserById, isDatabaseConfigured } from '@recallify/db';
import { getAuthContext } from '@/lib/auth-helpers';

export async function GET(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ dbConfigured: false, user: null, token: null });
  }

  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ dbConfigured: true, user: null, token: null });
  }

  try {
    const user = await getUserById(auth.userId);
    if (!user) {
      return NextResponse.json({ dbConfigured: true, user: null, token: null });
    }
    return NextResponse.json({ dbConfigured: true, user, token: auth.token });
  } catch {
    return NextResponse.json({ dbConfigured: true, user: null, token: null });
  }
}

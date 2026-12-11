import { createAuthedSupabaseClient, isSupabaseConfigured } from '@recallify/db';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface AuthContext {
  supabase: SupabaseClient;
  userId: string;
}

/**
 * Validates the Authorization Bearer token from a Next.js API route request
 * and returns a scoped Supabase client + userId, or null if unauthenticated/unconfigured.
 */
export async function getAuthContext(request: Request): Promise<AuthContext | null> {
  if (!isSupabaseConfigured()) return null;

  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const supabase = createAuthedSupabaseClient(token);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;

  return { supabase, userId: data.user.id };
}

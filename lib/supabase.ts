import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** False in local demo mode: the game still plays, but nothing is saved or ranked. */
export const hasSupabase = Boolean(url && key);

let browser: SupabaseClient | null = null;

export function browserClient(): SupabaseClient | null {
  if (!hasSupabase || typeof window === "undefined") return null;
  browser ??= createClient(url!, key!, { auth: { persistSession: true, storageKey: "databites-auth", autoRefreshToken: true } });
  return browser;
}

export function serverClient(): SupabaseClient | null {
  if (!hasSupabase) return null;
  return createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
}

/**
 * The player's random id. Created on first save with Supabase anonymous sign-in:
 * no email, no password, kept only in this browser.
 */
export async function ensurePlayer(): Promise<string | null> {
  const sb = browserClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  if (data.session) return data.session.user.id;
  const res = await sb.auth.signInAnonymously();
  if (res.error) throw res.error;
  return res.data.user?.id ?? null;
}

export async function currentPlayerId(): Promise<string | null> {
  const sb = browserClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.user.id ?? null;
}

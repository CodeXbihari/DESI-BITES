import { createClient, processLock, type SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseEnvironment } from '../config/supabaseEnvironment.ts';
import { createSupabaseAuthAdapter, type SupabaseAppUser } from './supabaseAuthCore.ts';

let runtime: { client: SupabaseClient; adapter: ReturnType<typeof createSupabaseAuthAdapter> } | undefined;

export function supabaseAuthRuntime() {
  if (process.env.EXPO_PUBLIC_AUTH_MODE !== 'supabase' || process.env.EXPO_PUBLIC_DESII_BACKEND !== 'supabase') {
    throw new Error('This build requires Supabase Auth and the Supabase backend.');
  }
  if (!runtime) {
    const target = requireSupabaseEnvironment(process.env.EXPO_PUBLIC_DESII_ENVIRONMENT,
      process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    const { stagingSessionStorage } = require('./stagingSessionStorage') as typeof import('./stagingSessionStorage');
    const storage = stagingSessionStorage();
    const storageKey = `desii-${target.environment}-auth-v2`;
    const client = createClient(target.endpoint, target.key, { auth: {
      storage, storageKey, autoRefreshToken: true, persistSession: true,
      detectSessionInUrl: false, lock: processLock,
    } });
    runtime = { client, adapter: createSupabaseAuthAdapter(client, async () => {
      await storage.removeItem(storageKey);
      await storage.removeItem(`${storageKey}-code-verifier`);
      await storage.removeItem(`${storageKey}-user`);
    }) };
  }
  return runtime;
}

export function supabaseCurrentUser(): SupabaseAppUser | null {
  return runtime?.adapter.currentUser() ?? null;
}

export type { SupabaseAppUser };

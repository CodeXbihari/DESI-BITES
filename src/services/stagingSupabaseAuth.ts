// Compatibility exports for modules being moved to the shared Supabase Auth
// runtime. Authentication itself is no longer isolated to staging.
import { supabaseAuthRuntime, supabaseCurrentUser } from './supabaseAuthRuntime';

export function isStagingSupabaseAuth() {
  return process.env.EXPO_PUBLIC_DESII_ENVIRONMENT === 'staging';
}

export function stagingAuthRuntime() { return supabaseAuthRuntime(); }
export function stagingCurrentUser() { return supabaseCurrentUser(); }
export type { SupabaseAppUser } from './supabaseAuthRuntime';

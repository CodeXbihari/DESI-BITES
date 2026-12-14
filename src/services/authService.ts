import { supabaseAuthRuntime } from './supabaseAuthRuntime';
import type { AuthUser, OtpConfirmation } from './authTypes';

export function observeAuth(next: (user: AuthUser | null) => void, failed: (error: unknown) => void) {
  try { return supabaseAuthRuntime().adapter.observeAuth(next, failed); }
  catch (error) { failed(error); return () => {}; }
}

export async function requestCustomerEmailOtp(value: string, options: { allowSignup: boolean; displayName: string }): Promise<OtpConfirmation> {
  return supabaseAuthRuntime().adapter.requestOtp(value, options);
}

export async function signOutUser() { return supabaseAuthRuntime().adapter.logout(); }
export async function saveDisplayName(name: string) { return supabaseAuthRuntime().adapter.saveDisplayName(name); }

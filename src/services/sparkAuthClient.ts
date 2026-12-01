import type { OtpConfirmation } from './authTypes';

type AppCheckToken = () => Promise<string | null>;
type VerifiedSession = { user: { getIdTokenResult(forceRefresh?: boolean): Promise<{ claims: Record<string, unknown> }> } };

export async function callSparkAuth<T>(appCheckToken: AppCheckToken, body: Record<string, unknown>, idToken?: string): Promise<T> {
  const endpoint = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (endpoint !== 'https://cxqulxxpaorglpwowaoq.supabase.co' || !key?.startsWith('sb_publishable_')) {
    throw new Error('Supabase sign-in is unavailable for this build.');
  }
  const appCheck = await appCheckToken();
  if (!appCheck) throw new Error('App verification failed. Reopen the registered app.');
  const cancellation = new AbortController();
  const timeout = setTimeout(() => cancellation.abort(), 30_000);
  try {
    const response = await fetch(endpoint + '/functions/v1/desii-firebase-auth', {
      method: 'POST', headers: { apikey: key, 'content-type': 'application/json', 'x-firebase-appcheck': appCheck,
        ...(idToken ? { Authorization: 'Bearer ' + idToken } : {}) }, body: JSON.stringify(body), signal: cancellation.signal,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(typeof result?.message === 'string' && result.message.length <= 160
      ? result.message : 'The sign-in service is temporarily unavailable.');
    if (!result || typeof result !== 'object') throw new Error('The sign-in service returned an invalid response.');
    return result as T;
  } finally { clearTimeout(timeout); }
}

export async function requestSparkOtp(phoneNumber: string, options: { allowSignup: boolean; displayName: string; audience?: 'customer' | 'staff' },
  appCheck: AppCheckToken, signIn: (token: string) => Promise<VerifiedSession>): Promise<OtpConfirmation> {
  const { challengeId } = await callSparkAuth<{ challengeId?: string }>(appCheck, {
    action: 'send', phoneNumber, audience: options.audience ?? 'customer', allowSignup: options.allowSignup,
  });
  if (!challengeId) throw new Error('The SMS service returned an invalid session.');
  return {
    resend: async () => { await callSparkAuth(appCheck, { action: 'resend', phoneNumber, challengeId }); },
    confirm: async code => {
      const { customToken } = await callSparkAuth<{ customToken?: string }>(appCheck, {
        action: 'verify', phoneNumber, challengeId, code, displayName: options.displayName,
      });
      if (!customToken) throw new Error('The verification service did not issue a sign-in token.');
      const result = await signIn(customToken);
      if ((await result.user.getIdTokenResult(true)).claims.role !== 'authenticated') {
        throw new Error('This Firebase account is not ready for Supabase access.');
      }
      return result;
    },
  };
}

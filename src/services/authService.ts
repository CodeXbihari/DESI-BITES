import type { AuthUser, OtpConfirmation } from './authTypes';
import { invokeCustomerOtpCallable } from './nativeCustomerCallable';
import { isSparkAuthPreviewEnabled } from '../config/supabasePreview';
import { requestSparkOtp } from './sparkAuthClient';
import { getNativeAppCheckToken } from './nativeAppCheck';

// Load only on use so missing native modules produce a setup error, not an app crash.
function nativeAuth() {
  try {
    const sdk = require('@react-native-firebase/auth') as typeof import('@react-native-firebase/auth');
    return { sdk, auth: sdk.getAuth() };
  } catch {
    throw new Error('Phone sign-in needs a Firebase-configured development build. It is unavailable in Expo Go. See README.md.');
  }
}

export function observeAuth(callback: (user: AuthUser | null) => void, onError: (error: unknown) => void): () => void {
  try {
    const { sdk, auth } = nativeAuth();
    return sdk.onAuthStateChanged(auth, (user) => callback(user?.phoneNumber ? user : null), onError);
  } catch (error) {
    onError(error);
    return () => {};
  }
}

export async function requestPhoneOtp(phone: string): Promise<OtpConfirmation> {
  const { sdk, auth } = nativeAuth();
  return sdk.signInWithPhoneNumber(auth, phone);
}

export async function requestCustomerOtp(phone: string, options: { allowSignup: boolean; displayName: string; audience?: 'customer' | 'staff' }): Promise<OtpConfirmation> {
  const { sdk, auth } = nativeAuth();
  if (isSparkAuthPreviewEnabled()) return requestSparkOtp(phone, options, getNativeAppCheckToken, token => sdk.signInWithCustomToken(auth, token));
  const sent = await invokeCustomerOtpCallable<{ challengeId?: string }>('customerOtpSend', { phoneNumber: phone, allowSignup: options.allowSignup, displayName: options.displayName });
  if (!sent.challengeId) throw new Error('The SMS service returned an invalid session. Please try again.');
  return {
    resend: async () => { await invokeCustomerOtpCallable('customerOtpResend', { challengeId: sent.challengeId! }); },
    confirm: async code => {
      const result = await invokeCustomerOtpCallable<{ customToken?: string }>('customerOtpVerify', { challengeId: sent.challengeId!, code });
      if (!result.customToken) throw new Error('The verification service did not issue a sign-in token.');
      return sdk.signInWithCustomToken(auth, result.customToken);
    },
  };
}

export async function signOutUser(): Promise<void> {
  const { sdk, auth } = nativeAuth();
  await sdk.signOut(auth);
}

export async function signInWithCustomToken(token: string) {
  const { sdk, auth } = nativeAuth();
  return sdk.signInWithCustomToken(auth, token);
}

export async function saveDisplayName(displayName: string): Promise<void> {
  const { sdk, auth } = nativeAuth();
  if (!auth.currentUser) throw new Error('Sign in before updating your name.');
  await sdk.updateProfile(auth.currentUser, { displayName });
}

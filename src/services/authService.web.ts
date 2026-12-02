import { onAuthStateChanged, RecaptchaVerifier, signInWithPhoneNumber, signInWithCustomToken as signInWithFirebaseCustomToken, signOut } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getWebAuth } from '../config/firebase.web';
import type { AuthUser, OtpConfirmation } from './authTypes';
import { isSparkAuthPreviewEnabled } from '../config/supabasePreview';
import { requestSparkOtp } from './sparkAuthClient';
import { getWebAppCheckToken } from './sparkRole.web';

export function observeAuth(callback: (user: AuthUser | null) => void, onError: (error: unknown) => void): () => void {
  try {
    return onAuthStateChanged(getWebAuth(), user => callback(user?.phoneNumber ? user : null), onError);
  } catch (error) {
    onError(error);
    return () => {};
  }
}

export async function requestPhoneOtp(phone: string): Promise<OtpConfirmation> {
  const auth = getWebAuth();
  const panel = document.createElement('div');
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', 'Phone sign-in security verification');
  Object.assign(panel.style, {
    position: 'fixed', bottom: '16px', left: '8px', zIndex: '99999',
    background: '#FFF0D7', padding: '8px', borderRadius: '8px', maxWidth: 'calc(100vw - 16px)',
  });
  const challenge = document.createElement('div');
  const cancel = document.createElement('button');
  cancel.textContent = 'Cancel verification';
  panel.append(challenge, cancel);
  document.body.appendChild(panel);
  let verifier: RecaptchaVerifier | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const cancellation = new Promise<never>((_, reject) => {
      cancel.onclick = () => reject(new Error('Security verification cancelled. Please try again.'));
      timeout = setTimeout(() => reject(new Error('Security verification timed out. Please try again.')), 120_000);
    });
    verifier = new RecaptchaVerifier(auth, challenge, { size: 'normal' });
    return await Promise.race([signInWithPhoneNumber(auth, phone, verifier), cancellation]);
  } finally {
    clearTimeout(timeout);
    verifier?.clear();
    panel.remove();
  }
}

export async function requestCustomerOtp(phone: string, options: { allowSignup: boolean; displayName: string; audience?: 'customer' | 'staff' }): Promise<OtpConfirmation> {
  const auth = getWebAuth();
  if (isSparkAuthPreviewEnabled()) return requestSparkOtp(phone, options, getWebAppCheckToken, token => signInWithFirebaseCustomToken(auth, token));
  const functions = getFunctions(auth.app, 'us-central1');
  type SendRequest = { phoneNumber: string; allowSignup: boolean; displayName: string };
  const send = httpsCallable<SendRequest, { challengeId: string }>(functions, 'customerOtpSend');
  const sent = (await send({ phoneNumber: phone, allowSignup: options.allowSignup, displayName: options.displayName })).data;
  if (!sent.challengeId) throw new Error('The SMS service returned an invalid session. Please try again.');
  const resend = httpsCallable<{ challengeId: string }, { resent: boolean }>(functions, 'customerOtpResend');
  const verify = httpsCallable<{ challengeId: string; code: string }, { customToken: string }>(functions, 'customerOtpVerify');
  return {
    resend: async () => { await resend({ challengeId: sent.challengeId }); },
    confirm: async code => {
      const result = await verify({ challengeId: sent.challengeId, code });
      if (!result.data.customToken) throw new Error('The verification service did not issue a sign-in token.');
      return signInWithFirebaseCustomToken(auth, result.data.customToken);
    },
  };
}

export async function signOutUser(): Promise<void> {
  await signOut(getWebAuth());
}

export async function signInWithCustomToken(token: string) {
  return signInWithFirebaseCustomToken(getWebAuth(), token);
}

export async function saveDisplayName(displayName: string): Promise<void> {
  const { updateProfile } = await import('firebase/auth');
  const user = getWebAuth().currentUser;
  if (!user) throw new Error('Sign in before updating your name.');
  await updateProfile(user, { displayName });
}

import { getApp } from '@react-native-firebase/app';
import { getNativeAppCheckToken } from './nativeAppCheck.ts';
import { appCheckHeaders } from './appCheckPolicy.ts';

export async function invokeCustomerOtpCallable<T>(name: 'customerOtpSend' | 'customerOtpResend' | 'customerOtpVerify', data: Record<string, unknown>, fetcher: typeof fetch = fetch, getCheckToken: () => Promise<string | null> = getNativeAppCheckToken): Promise<T> {
  const projectId = getApp().options.projectId;
  if (!projectId || !/^[a-z][a-z0-9-]{4,62}$/.test(projectId)) throw new Error('Firebase project configuration is missing.');
  const appCheckToken = await getCheckToken();
  if (!appCheckToken) throw new Error('App verification could not be completed. Update and reopen the app.');
  let response: Response;
  try {
    response = await fetcher(`https://us-central1-${projectId}.cloudfunctions.net/${name}`, {
      method: 'POST', headers: appCheckHeaders({ 'Content-Type': 'application/json' }, appCheckToken), body: JSON.stringify({ data }),
    });
  } catch {
    throw Object.assign(new Error('Check your internet connection and try again.'), { code: 'auth/network-request-failed' });
  }
  let body: { result?: T; data?: T; error?: { status?: string; message?: string } };
  try { body = await response.json() as typeof body; }
  catch { throw new Error('The verification service returned an invalid response. Please try again.'); }
  if (!response.ok || body.error) {
    const status = body.error?.status?.toLowerCase().replaceAll('_', '-') ?? 'internal';
    throw Object.assign(new Error(body.error?.message ?? 'Firebase callable request failed.'), { code: `functions/${status}` });
  }
  if (Object.hasOwn(body, 'result')) return body.result as T;
  if (Object.hasOwn(body, 'data')) return body.data as T;
  throw new Error('The verification service returned an invalid response. Please try again.');
}

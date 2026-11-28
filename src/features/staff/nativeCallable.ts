import { requireNativeStage1 } from '../../config/nativeStage1.ts';
import { getNativeAppCheckToken } from '../../services/nativeAppCheck.ts';
import { appCheckHeaders } from '../../services/appCheckPolicy.ts';

export interface CallableSession {
  uid: string;
  getIdToken: () => Promise<string>;
}

// Firebase Functions v2 callable HTTP wire format. The ID token is verified by
// the Functions emulator/Admin SDK; callers cannot supply an authorization role.
export async function invokeNativeCallable<T>(
  functionName: 'adminManage' | 'staffManage' | 'locationManage' | 'createCustomerQuote' | 'confirmCustomerOrder' | 'getCustomerOrder',
  data: Record<string, unknown>,
  getSession: () => CallableSession | null,
  fetcher: typeof fetch = fetch,
  readinessValue?: unknown,
  getCheckToken: () => Promise<string | null> = getNativeAppCheckToken,
): Promise<T> {
  const readiness = requireNativeStage1(readinessValue ?? requireRuntimeReadiness());
  const session = getSession();
  if (!session?.uid) throw Object.assign(new Error('Sign in to continue.'), { code: 'functions/unauthenticated' });
  const token = await session.getIdToken();
  if (!token) throw Object.assign(new Error('Firebase sign-in token is unavailable.'), { code: 'functions/unauthenticated' });
  if (getSession()?.uid !== session.uid) throw new Error('Your sign-in changed. Sign in again to continue.');
  const appCheckToken = await getCheckToken();
  if (!appCheckToken && !readiness.projectId.startsWith('demo-')) throw Object.assign(new Error('App verification could not be completed. Update and reopen the app.'), { code: 'functions/unauthenticated' });
  const headers = appCheckHeaders({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, appCheckToken);
  const response = await fetcher(`http://${readiness.host}:${readiness.functionsPort}/${readiness.projectId}/us-central1/${functionName}`, {
    method: 'POST', headers,
    body: JSON.stringify({ data }),
  });
  const body = await response.json() as { result?: T; data?: T; error?: { status?: string; message?: string } };
  if (!response.ok || body.error) {
    const status = body.error?.status?.toLowerCase().replaceAll('_', '-') ?? 'internal';
    throw Object.assign(new Error(body.error?.message ?? 'Firebase callable request failed.'), { code: `functions/${status}` });
  }
  if (Object.prototype.hasOwnProperty.call(body, 'result')) return body.result as T;
  if (Object.prototype.hasOwnProperty.call(body, 'data')) return body.data as T;
  throw Object.assign(new Error('Firebase callable returned an invalid response.'), { code: 'functions/internal' });
}

function requireRuntimeReadiness(): unknown {
  const { NativeModules } = require('react-native') as typeof import('react-native');
  return NativeModules.DesiiStage1Runtime;
}

// Historical test fixture from 6da2b57; never imported by the application.
import { requireNativeStage1 } from '../../../src/config/nativeStage1.ts';
import { PRODUCTION_PROJECT_ID, requireProductionProject } from '../../../src/config/firebaseTarget.ts';
import { appCheckHeaders } from '../../../src/services/appCheckPolicy.ts';

export interface CallableSession {
  uid: string;
  getIdToken: () => Promise<string>;
}

// Firebase Functions v2 callable HTTP wire format. The ID token is verified by
// the Functions emulator/Admin SDK; callers cannot supply an authorization role.
export async function invokeNativeCallable<T>(
  functionName: 'adminManage' | 'staffManage' | 'locationManage' | 'createCustomerQuote' | 'confirmCustomerOrder' | 'getCustomerOrder' | 'createCustomerPaymentOrder' | 'verifyCustomerPayment' | 'ownerPaymentLedger' | 'reconcileOwnerPayment' | 'requestPaymentRefund',
  data: Record<string, unknown>,
  getSession: () => CallableSession | null,
  fetcher: typeof fetch = fetch,
  readinessValue?: unknown,
  getCheckToken?: () => Promise<string | null>,
): Promise<T> {
  const runtimeReadiness = readinessValue ?? getRuntimeReadiness();
  const emulator = runtimeReadiness != null;
  const readiness = emulator ? requireNativeStage1(runtimeReadiness) : null;
  const projectId = emulator ? readiness!.projectId : (await import('@react-native-firebase/app')).getApp().options.projectId;
  if (emulator) {
    if (projectId !== 'demo-desiibites-stage1') throw new Error('Native emulator project mismatch.');
  } else {
    requireProductionProject(projectId);
    if ((await import('@react-native-firebase/auth')).getAuth().emulatorConfig) throw new Error('Production Functions cannot use an Auth Emulator session.');
  }
  const session = getSession();
  if (!session?.uid) throw Object.assign(new Error('Sign in to continue.'), { code: 'functions/unauthenticated' });
  const token = await session.getIdToken();
  if (!token) throw Object.assign(new Error('Firebase sign-in token is unavailable.'), { code: 'functions/unauthenticated' });
  if (getSession()?.uid !== session.uid) throw new Error('Your sign-in changed. Sign in again to continue.');
  const appCheckToken = getCheckToken ? await getCheckToken() : emulator ? null : await (await import('../../../src/services/nativeAppCheck.ts')).getNativeAppCheckToken();
  if (!appCheckToken && !emulator) throw Object.assign(new Error('App verification could not be completed. Update and reopen the app.'), { code: 'functions/unauthenticated' });
  const headers = appCheckHeaders({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, appCheckToken);
  const endpoint = emulator
    ? `http://${readiness!.host}:${readiness!.functionsPort}/${readiness!.projectId}/us-central1/${functionName}`
    : `https://us-central1-${projectId}.cloudfunctions.net/${functionName}`;
  const response = await fetcher(endpoint, {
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

function getRuntimeReadiness(): unknown {
  const { NativeModules } = require('react-native') as typeof import('react-native');
  return NativeModules.DesiiStage1Runtime ?? null;
}

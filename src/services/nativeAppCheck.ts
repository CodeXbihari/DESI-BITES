import { requireNativeStage1 } from '../config/nativeStage1.ts';
import { nativeAppCheckProviders } from './appCheckPolicy.ts';
import { requireProductionProject } from '../config/firebaseTarget.ts';

type NativeAppCheckInstance = unknown;
let initialization: Promise<NativeAppCheckInstance | null> | null = null;
let instance: NativeAppCheckInstance | null = null;

/**
 * Initializes native App Check before Auth observers and app-owned callable
 * requests. The dedicated Stage 1 app is exempt only after its native module
 * proves the synthetic project and exact loopback endpoints.
 */
export function initializeNativeAppCheck(): Promise<NativeAppCheckInstance | null> {
  const { NativeModules, Platform } = require('react-native') as typeof import('react-native');
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return Promise.resolve(null);
  if (initialization) return initialization;
  initialization = (async () => {
    const nativeReadiness = NativeModules.DesiiStage1Runtime;
    if (nativeReadiness != null) {
      requireNativeStage1(nativeReadiness);
      return null;
    }
    const { getApp } = require('@react-native-firebase/app') as typeof import('@react-native-firebase/app');
    const { getToken, initializeAppCheck, ReactNativeFirebaseAppCheckProvider } = require('@react-native-firebase/app-check') as typeof import('@react-native-firebase/app-check');
    const app = getApp();
    requireProductionProject(app.options.projectId);
    const provider = new ReactNativeFirebaseAppCheckProvider();
    provider.configure(nativeAppCheckProviders(__DEV__));
    // RNFirebase's modular facade returns before its native provider setup has
    // completed. Waiting for the first token makes this initialization promise
    // the readiness barrier before Auth and app-owned callables start.
    const appCheck = initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
    let result;
    for (let attempt = 0; ; attempt += 1) {
      try { result = await getToken(appCheck); break; }
      catch (error) {
        const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
        if (code !== 'appCheck/provider-not-ready' || attempt >= 19) throw error;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
    if (!result.token) throw new Error('App verification did not return a token.');
    instance = appCheck;
    return appCheck;
  })().catch(error => {
    initialization = null;
    throw error;
  });
  return initialization;
}

export async function getNativeAppCheckToken(): Promise<string | null> {
  const appCheck = await initializeNativeAppCheck();
  if (!appCheck) return null;
  const { getToken } = require('@react-native-firebase/app-check') as typeof import('@react-native-firebase/app-check');
  const result = await getToken((instance ?? appCheck) as import('@react-native-firebase/app-check').AppCheck);
  if (!result.token) throw new Error('App verification did not return a token.');
  return result.token;
}

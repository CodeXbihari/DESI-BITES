import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import type { FirebaseApp } from 'firebase/app';
import { customerEmulatorEnabled, getCustomerEmulator } from './customerEmulator.web.ts';
import { webAppCheckSiteKey } from '../services/appCheckPolicy.ts';

const appCheckInitialized = new WeakSet<FirebaseApp>();

export function initializeWebAppCheck(app: FirebaseApp, siteKey = webAppCheckSiteKey(process.env.EXPO_PUBLIC_FIREBASE_APPCHECK_SITE_KEY)): void {
  if (!siteKey || appCheckInitialized.has(app)) return;
  initializeAppCheck(app, { provider: new ReCaptchaV3Provider(siteKey), isTokenAutoRefreshEnabled: true });
  appCheckInitialized.add(app);
}

export function getWebAuth() {
  if (customerEmulatorEnabled()) return getCustomerEmulator().auth;
  const config = {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  };
  if (Object.values(config).some(value => !value)) {
    throw new Error('Firebase web configuration is missing. Fill in .env using .env.example and restart Expo.');
  }
  const app = getApps().length ? getApp() : initializeApp(config);
  // Web SDK callables attach the verified App Check token automatically.
  // Without a site key the app can still sign in, while protected backend calls
  // fail closed at Functions until the owner supplies the public site key.
  initializeWebAppCheck(app);
  return getAuth(app);
}

// Historical test fixture from 6da2b57; never imported by the application.
import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFunctions, type Functions } from 'firebase/functions';
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from 'firebase/app-check';
import type { FirebaseApp } from 'firebase/app';
import { customerEmulatorEnabled, getCustomerEmulator } from '../../../src/config/customerEmulator.web.ts';
import { webAppCheckSiteKey } from '../../../src/services/appCheckPolicy.ts';
import { PRODUCTION_PROJECT_ID } from '../../../src/config/firebaseTarget.ts';

const appChecks = new WeakMap<FirebaseApp, AppCheck>();

export function initializeWebAppCheck(app: FirebaseApp, siteKey = webAppCheckSiteKey(process.env.EXPO_PUBLIC_FIREBASE_APPCHECK_SITE_KEY)): void {
  if (!siteKey || appChecks.has(app)) return;
  appChecks.set(app, initializeAppCheck(app, { provider: new ReCaptchaV3Provider(siteKey), isTokenAutoRefreshEnabled: true }));
}

export function getConfiguredWebAppCheck() {
  return appChecks.get(getWebAuth().app);
}

export function getWebAuth() {
  if (customerEmulatorEnabled()) return getCustomerEmulator().auth;
  const config = {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  };
  if (Object.entries(config).some(([key, value]) => !value && key !== 'messagingSenderId')) {
    throw new Error('Firebase web configuration is missing. Fill in .env using .env.example and restart Expo.');
  }
  if (config.projectId !== PRODUCTION_PROJECT_ID) throw new Error('Firebase web project does not match the configured Desi Bytes production project.');
  if (typeof __DEV__ !== 'undefined' && !__DEV__ && !webAppCheckSiteKey(process.env.EXPO_PUBLIC_FIREBASE_APPCHECK_SITE_KEY)) {
    throw new Error('Production App Check is not configured. Add the approved reCAPTCHA site key and restart the app.');
  }
  const app = getApps().length ? getApp() : initializeApp(config);
  // Web SDK callables attach the verified App Check token automatically.
  // Without a site key the app can still sign in, while protected backend calls
  // fail closed at Functions until the owner supplies the public site key.
  initializeWebAppCheck(app);
  return getAuth(app);
}

export function getWebFunctions(): Functions {
  if (customerEmulatorEnabled()) return getCustomerEmulator().functions;
  const auth = getWebAuth();
  return getFunctions(auth.app, 'us-central1');
}

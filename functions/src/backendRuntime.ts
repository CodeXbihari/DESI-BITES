import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getEmulatorApp, getEmulatorFirestore } from './adminQuoteStore.ts';
import { EMULATOR_PROJECT, STAGE5_EMULATOR_PROJECT, requireQuoteEmulators } from './emulatorOnly.ts';

export const PRODUCTION_PROJECT_ID = 'desi-bytes-dbc89';
export type BackendMode = 'emulator' | 'production';
export interface BackendRuntime { mode: BackendMode; projectId: string; db: Firestore; app: ReturnType<typeof initializeApp> }

/** Keep the existing exact emulator boundary and permit production only in the named project. */
export function getBackendRuntime(env: NodeJS.ProcessEnv = process.env): BackendRuntime {
  if (env.FUNCTIONS_EMULATOR === 'true') {
    requireQuoteEmulators(env);
    const projectId = env.DESII_STAGE5_ISOLATED_TEST === '1' ? STAGE5_EMULATOR_PROJECT : EMULATOR_PROJECT;
    return { mode: 'emulator', projectId, db: getEmulatorFirestore(), app: getEmulatorApp() };
  }
  if (env.FUNCTIONS_EMULATOR !== undefined || env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST || env.FUNCTIONS_EMULATOR_HOST) {
    throw new Error('Production backend cannot run with emulator endpoints configured.');
  }
  let configuredProject: unknown;
  try { configuredProject = JSON.parse(env.FIREBASE_CONFIG ?? '{}').projectId; }
  catch { throw new Error('Invalid Firebase runtime configuration.'); }
  if (env.GCLOUD_PROJECT !== PRODUCTION_PROJECT_ID || configuredProject !== PRODUCTION_PROJECT_ID) {
    throw new Error('Production backend is restricted to the configured Desi Bytes Firebase project.');
  }
  const app = getApps().find(item => item.name === '[DEFAULT]') ?? initializeApp({ projectId: PRODUCTION_PROJECT_ID });
  if (app.options.projectId !== PRODUCTION_PROJECT_ID) throw new Error('Firebase Admin app project does not match production.');
  return { mode: 'production', projectId: PRODUCTION_PROJECT_ID, db: getFirestore(app), app };
}

export function getBackendAuth() { return getAuth(getBackendRuntime().app); }

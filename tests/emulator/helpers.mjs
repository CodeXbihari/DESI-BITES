import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, signInAnonymously, signOut } from 'firebase/auth';
import { doc, getFirestore, setDoc, terminate } from 'firebase/firestore';
import { createWebAdapter } from '../../src/backend/firestore/adapter.web.ts';
import { createRepositories } from '../../src/backend/createRepositories.ts';
import { fixtureDocuments } from './fixtures.mjs';

const stage5 = process.env.DESII_STAGE5_ISOLATED_TEST === '1';
export const projectId = stage5 ? 'demo-desi-bites-stage5-test' : 'demo-desiibites-stage1';
export const functionsPort = stage5 ? 5101 : 5001;
const authPort = stage5 ? 9199 : 9099;
const firestorePort = stage5 ? 8180 : 8080;
export const target = Object.freeze({ mode: 'emulator', development: true, projectId, host: '127.0.0.1', authPort, firestorePort });

export function requireLocalEmulators() {
  const functionsHost = `127.0.0.1:${functionsPort}`;
  let configuredProject = null;
  try { configuredProject = JSON.parse(process.env.FIREBASE_CONFIG ?? '{}').projectId ?? null; } catch { /* fail closed below */ }
  if (process.env.FIRESTORE_EMULATOR_HOST !== `127.0.0.1:${firestorePort}`
    || process.env.FIREBASE_AUTH_EMULATOR_HOST !== `127.0.0.1:${authPort}`
    || process.env.FUNCTIONS_EMULATOR_HOST !== functionsHost
    || process.env.GCLOUD_PROJECT !== projectId
    || (stage5 && (configuredProject !== projectId || process.env.FUNCTIONS_EMULATOR !== 'true'))
    || (!stage5 && process.env.DESII_STAGE5_ISOLATED_TEST === '1')) {
    throw new Error('Tests require the exact loopback emulator suite and synthetic project. No cloud or other emulator fallback.');
  }
}
export async function environment() {
  requireLocalEmulators();
  return initializeTestEnvironment({ projectId, firestore: { host: target.host, port: target.firestorePort, rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
}
export async function seed(env, extra = []) {
  requireLocalEmulators();
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    for (const [path, data] of [...fixtureDocuments(), ...extra]) await setDoc(doc(context.firestore(), path), data);
  });
}
let next = 0;
export async function webClient() {
  requireLocalEmulators();
  // Deliberately synthetic app configuration; no .env or native config is read.
  const app = initializeApp({ projectId, apiKey: 'emulator-only', appId: 'emulator-only' }, `stage1-${++next}`);
  const adapter = createWebAdapter(app, target), auth = getAuth(app);
  await signInAnonymously(auth);
  const repositories = await createRepositories({ authMode: 'firebase', platform: 'web', target }, async () => adapter);
  return {
    app, auth, adapter, repositories, db: getFirestore(app),
    async close() { await signOut(auth); await terminate(getFirestore(app)); await deleteApp(app); },
  };
}

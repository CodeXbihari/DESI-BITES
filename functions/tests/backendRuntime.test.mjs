import test from 'node:test';
import assert from 'node:assert/strict';
import { getBackendRuntime, PRODUCTION_PROJECT_ID } from '../src/backendRuntime.ts';

test('production backend rejects project mismatch, malformed config and all emulator endpoints before Admin access', () => {
  const production = { GCLOUD_PROJECT: PRODUCTION_PROJECT_ID, FIREBASE_CONFIG: JSON.stringify({ projectId: PRODUCTION_PROJECT_ID }) };
  for (const env of [
    {},
    { ...production, GCLOUD_PROJECT: 'another-project' },
    { ...production, FIREBASE_CONFIG: JSON.stringify({ projectId: 'another-project' }) },
    { ...production, FIREBASE_CONFIG: '{' },
    { ...production, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180' },
    { ...production, FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9199' },
    { ...production, FUNCTIONS_EMULATOR_HOST: '127.0.0.1:5101' },
    { ...production, FUNCTIONS_EMULATOR: 'false' },
  ]) assert.throws(() => getBackendRuntime(env));
});

test('valid production runtime is pinned to the configured project', () => {
  const production = getBackendRuntime({ GCLOUD_PROJECT: PRODUCTION_PROJECT_ID, FIREBASE_CONFIG: JSON.stringify({ projectId: PRODUCTION_PROJECT_ID }) });
  assert.equal(production.mode, 'production');
  assert.equal(production.projectId, PRODUCTION_PROJECT_ID);
});

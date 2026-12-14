import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deleteApp, getApps } from 'firebase/app';
import { getWebAuth } from './fixtures/legacy/firebase.web.ts';

const keys = [
  'EXPO_PUBLIC_FIREBASE_API_KEY',
  'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  'EXPO_PUBLIC_FIREBASE_APP_ID',
];

test('rejects incomplete web configuration before initializing Firebase', () => {
  const original = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  try {
    delete process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
    assert.throws(() => getWebAuth(), /configuration is missing/);
    assert.equal(getApps().length, 0);
  } finally {
    if (original !== undefined) process.env.EXPO_PUBLIC_FIREBASE_API_KEY = original;
  }
});

test('initializes the configured web project once without sending SMS', async () => {
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const previousDev = globalThis.__DEV__;
  Object.assign(process.env, { EXPO_PUBLIC_FIREBASE_API_KEY: 'synthetic-public-api-key',
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'fixture.invalid', EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'desi-bytes-dbc89',
    EXPO_PUBLIC_FIREBASE_APP_ID: '1:1234567890:web:fixture' });
  globalThis.__DEV__ = true;
  try {
  const first = getWebAuth();
  const second = getWebAuth();
  assert.equal(first, second);
  assert.equal(getApps().length, 1);
  assert.equal(first.app.options.projectId, process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID);
  assert.equal(first.app.options.appId, process.env.EXPO_PUBLIC_FIREBASE_APP_ID);
  assert.equal(first.currentUser, null);
  await deleteApp(first.app);
  } finally {
    for (const key of keys) previous[key] === undefined ? delete process.env[key] : process.env[key] = previous[key];
    if (previousDev === undefined) delete globalThis.__DEV__; else globalThis.__DEV__ = previousDev;
  }
});

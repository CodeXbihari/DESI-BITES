import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpsError } from 'firebase-functions/v2/https';
import { hasVerifiedAppCheck, requireCallableAppCheck, shouldEnforceCallableAppCheck } from '../src/appCheck.ts';

const isolatedStage5 = {
  FUNCTIONS_EMULATOR: 'true', GCLOUD_PROJECT: 'demo-desi-bites-stage5-test',
  FIREBASE_CONFIG: JSON.stringify({ projectId: 'demo-desi-bites-stage5-test' }),
  DESII_STAGE5_ISOLATED_TEST: '1', FUNCTIONS_EMULATOR_HOST: '127.0.0.1:5101',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9199',
};

test('callable App Check accepts only a populated verified app context', () => {
  assert.equal(hasVerifiedAppCheck({ appId: '1:123:android:abc' }), true);
  assert.equal(hasVerifiedAppCheck(null), false);
  assert.equal(hasVerifiedAppCheck({ appId: '' }), false);
  assert.equal(hasVerifiedAppCheck({ appId: 42 }), false);
});

test('callable App Check rejects missing and malformed contexts outside emulators', () => {
  for (const app of [undefined, null, {}, { appId: '' }]) {
    assert.throws(() => requireCallableAppCheck({ app }, {}), e => e instanceof HttpsError && e.code === 'unauthenticated');
  }
  assert.doesNotThrow(() => requireCallableAppCheck({ app: { appId: 'verified-app' } }, {}));
});

test('callable App Check bypass is bound to exact isolated loopback configuration', () => {
  assert.equal(shouldEnforceCallableAppCheck(isolatedStage5), false);
  assert.doesNotThrow(() => requireCallableAppCheck({}, isolatedStage5));
  for (const change of [
    { FUNCTIONS_EMULATOR_HOST: '10.0.0.1:5101' },
    { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' },
    { GCLOUD_PROJECT: 'desii-bites-production' },
    { FIREBASE_CONFIG: JSON.stringify({ projectId: 'desii-bites-production' }) },
  ]) {
    const unsafe = { ...isolatedStage5, ...change };
    assert.equal(shouldEnforceCallableAppCheck(unsafe), true);
    assert.throws(() => requireCallableAppCheck({}, unsafe), e => e.code === 'unauthenticated');
  }
  assert.equal(shouldEnforceCallableAppCheck({}), true);
});

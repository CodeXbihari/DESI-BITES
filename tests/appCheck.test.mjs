import test from 'node:test';
import assert from 'node:assert/strict';
import { appCheckHeaders, nativeAppCheckProviders, webAppCheckSiteKey } from '../src/services/appCheckPolicy.ts';

test('native App Check uses debug only for development and platform attestation in release', () => {
  assert.deepEqual(nativeAppCheckProviders(true), {
    android: { provider: 'debug' }, apple: { provider: 'debug' },
  });
  assert.deepEqual(nativeAppCheckProviders(false), {
    android: { provider: 'playIntegrity' }, apple: { provider: 'appAttestWithDeviceCheckFallback' },
  });
});

test('App Check header is added only for an available opaque token', () => {
  const base = { Authorization: 'Bearer opaque-auth-token' };
  assert.deepEqual(appCheckHeaders(base, null), base);
  assert.equal(appCheckHeaders(base, 'opaque-app-check-token')['X-Firebase-AppCheck'], 'opaque-app-check-token');
});

test('web App Check site key is optional and whitespace is ignored', () => {
  assert.equal(webAppCheckSiteKey(undefined), null);
  assert.equal(webAppCheckSiteKey('   '), null);
  assert.equal(webAppCheckSiteKey(' site-key '), 'site-key');
});

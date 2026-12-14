import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCustomerEmulatorAppVerifier, isCustomerEmulatorRuntimeAllowed } from '../src/config/customerEmulatorRuntime.ts';

test('web previews can opt into local customer emulators', () => {
  assert.equal(isCustomerEmulatorRuntimeAllowed('web', true), true);
  assert.equal(isCustomerEmulatorRuntimeAllowed('web', false), false);
});

test('Android requires the isolated Stage 1 native bootstrap before emulator auth is selected', () => {
  assert.equal(isCustomerEmulatorRuntimeAllowed('android', true, false), false);
  assert.equal(isCustomerEmulatorRuntimeAllowed('android', true, true), true);
  assert.equal(isCustomerEmulatorRuntimeAllowed('android', false, true), false);
});

test('other native platforms cannot inherit the Android emulator flag', () => {
  assert.equal(isCustomerEmulatorRuntimeAllowed('ios', true, true), false);
});

test('the test-only web phone verifier requires the exact enabled loopback Auth Emulator', async () => {
  const expected = { host: '127.0.0.1', authPort: 9099 };
  assert.equal(createCustomerEmulatorAppVerifier(false, expected, expected), null);
  assert.equal(createCustomerEmulatorAppVerifier(true, { host: 'localhost', port: 9099 }, expected), null);
  assert.equal(createCustomerEmulatorAppVerifier(true, { host: '127.0.0.1', port: 9098 }, expected), null);
  const verifier = createCustomerEmulatorAppVerifier(true, { host: '127.0.0.1', port: 9099 }, expected);
  assert.equal(verifier?.type, 'recaptcha');
  assert.equal(await verifier?.verify(), 'desii-local-auth-emulator-test-token');
  assert.doesNotThrow(() => verifier?._reset());
});

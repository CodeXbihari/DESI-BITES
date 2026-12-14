import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  notificationRecipientAllowed,
  PRODUCTION_FIREBASE_PROJECT_ID,
  resolveNotificationRuntime,
  STAGING_SUPABASE_PROJECT_REF,
  PRODUCTION_SUPABASE_PROJECT_REF,
} from '../supabase/functions/_shared/notificationIsolation.ts';

const uid = 'staging-synthetic-delivery-1';
const deviceToken = 'synthetic-test-device-token-1234567890';
const deviceHash = createHash('sha256').update(deviceToken).digest('hex');

function staging(overrides = {}) {
  return resolveNotificationRuntime({
    environment: 'staging',
    supabaseUrl: `https://${STAGING_SUPABASE_PROJECT_REF}.supabase.co`,
    firebaseProjectId: 'desii-bites-staging-fcm',
    firebaseServiceAccountProjectId: 'desii-bites-staging-fcm',
    allowedRecipientUids: uid,
    allowedDeviceTokenHashes: deviceHash,
    ...overrides,
  });
}

test('staging dispatcher config is pinned to the staging Supabase project and separate Firebase project', () => {
  const runtime = staging();
  assert.equal(runtime.environment, 'staging');
  assert.equal(runtime.firebaseProjectId, 'desii-bites-staging-fcm');
  assert.notEqual(runtime.firebaseProjectId, PRODUCTION_FIREBASE_PROJECT_ID);
});

test('missing environment, target, provider project, or allowlists fails closed', () => {
  assert.throws(() => resolveNotificationRuntime({}), /environment is not configured/);
  assert.throws(() => staging({ supabaseUrl: undefined }), /database target is invalid/);
  assert.throws(() => staging({ firebaseServiceAccountProjectId: 'different-project' }), /project configuration mismatch/);
  assert.throws(() => staging({ allowedRecipientUids: '' }), /allowlists are required/);
  assert.throws(() => staging({ allowedDeviceTokenHashes: '' }), /allowlists are required/);
});

test('staging refuses production Supabase and Firebase project targets', () => {
  assert.throws(() => staging({
    supabaseUrl: `https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`,
  }), /database environment mismatch/);
  assert.throws(() => staging({
    firebaseProjectId: PRODUCTION_FIREBASE_PROJECT_ID,
    firebaseServiceAccountProjectId: PRODUCTION_FIREBASE_PROJECT_ID,
  }), /cannot use the production Firebase project/);
});

test('staging sends only to the allowlisted synthetic account and approved device hash', () => {
  const runtime = staging();
  assert.equal(notificationRecipientAllowed(runtime, uid, deviceHash), true);
  assert.equal(notificationRecipientAllowed(runtime, 'another-synthetic-account', deviceHash), false);
  assert.equal(notificationRecipientAllowed(runtime, uid, '0'.repeat(64)), false);
});

test('malformed or oversized allowlists are rejected instead of partially accepted', () => {
  assert.throws(() => staging({ allowedDeviceTokenHashes: `${deviceHash},bad-hash` }), /allowlist configuration is invalid/);
  assert.throws(() => staging({ allowedRecipientUids: Array.from({ length: 101 }, (_, i) => `uid-${i}`).join(',') }), /allowlist configuration is invalid/);
});

test('production configuration is pinned to production but never selects that target for staging', () => {
  const runtime = resolveNotificationRuntime({
    environment: 'production',
    supabaseUrl: `https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`,
    firebaseProjectId: PRODUCTION_FIREBASE_PROJECT_ID,
    firebaseServiceAccountProjectId: PRODUCTION_FIREBASE_PROJECT_ID,
  });
  assert.equal(runtime.environment, 'production');
  assert.equal(notificationRecipientAllowed(runtime, uid, deviceHash), true);
});

test('dispatcher validates environment before claiming work and recipient before FCM send', () => {
  const source = readFileSync(new URL('../supabase/functions/desii-notification-dispatch/index.ts', import.meta.url), 'utf8');
  assert.ok(source.indexOf('resolveNotificationRuntime') < source.indexOf('claim_notification_delivery'));
  const allowedGuard = source.indexOf('Object.hasOwn(copy, eventType) && recipientAllowed');
  const sendRequest = source.indexOf('const response = await fetch(`https://fcm.googleapis.com/v1/projects/${runtime.firebaseProjectId}/messages:send`');
  assert.ok(allowedGuard >= 0 && sendRequest > allowedGuard);
  assert.doesNotMatch(source, /projects\/desi-bytes-dbc89\/messages:send/);
});

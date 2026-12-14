import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveProtectedAppRoute as route } from '../src/features/staff/roleRouting.ts';
const base = { initializing: false, uid: 'mapped-a', identityVerified: true, staffPending: false,
  staffVerified: false, ownerVerified: false, verificationFailed: false };

test('unauthenticated and unresolved identities never enter a protected route', () => {
  assert.equal(route({ ...base, uid: null }), 'denied');
  assert.equal(route({ ...base, identityVerified: false }), 'denied');
  assert.equal(route({ ...base, initializing: true }), 'initializing');
});
test('delayed delivery membership keeps customer fallback closed', () => {
  assert.equal(route({ ...base, staffPending: true }), 'verifying');
  assert.equal(route({ ...base, ownerPending: true }), 'verifying');
});
test('completed mapped identity with no staff or owner membership resolves customer route', () => {
  assert.equal(route(base), 'customer');
});
test('owner and delivery routes require their own verified backend result', () => {
  assert.equal(route({ ...base, ownerVerified: true, ownerUid: 'mapped-a' }), 'owner');
  assert.equal(route({ ...base, staffVerified: true, staffUid: 'mapped-a' }), 'delivery');
  assert.equal(route({ ...base, staffVerified: true, staffUid: 'different-user' }), 'customer');
});
test('multiple roles follow current delivery-first route policy', () => {
  assert.equal(route({ ...base, staffVerified: true, staffUid: 'mapped-a', ownerVerified: true, ownerUid: 'mapped-a' }), 'delivery');
});
test('failed role verification denies protected routing rather than granting another role', () => {
  assert.equal(route({ ...base, verificationFailed: true, staffVerified: true, staffUid: 'mapped-a', ownerVerified: true, ownerUid: 'mapped-a' }), 'denied');
  assert.equal(route({ ...base, verificationFailed: true }), 'denied');
});
test('account switch discards stale membership UID', () => {
  assert.equal(route({ ...base, uid: 'new-user', staffVerified: true, staffUid: 'old-user' }), 'customer');
  assert.equal(route({ ...base, uid: 'new-user', ownerVerified: true, ownerUid: 'old-user' }), 'customer');
});

test('owner access waits until the same signed-in identity is verified', () => {
  assert.equal(route({ ...base, ownerPending: true }), 'verifying');
  assert.equal(route({ ...base, ownerVerified: true, ownerUid: 'different-user' }), 'customer');
  assert.equal(route({ ...base, ownerVerified: true, ownerUid: 'mapped-a' }), 'owner');
});

test('membership failures and verification timeouts fail closed', () => {
  assert.equal(route({ ...base, verificationFailed: true }), 'denied');
  assert.equal(route({ ...base, staffPending: true, verificationFailed: true }), 'denied');
});

test('logout during verification cannot retain a protected route', () => {
  assert.equal(route({ ...base, uid: null, staffPending: true, staffVerified: true, staffUid: 'mapped-a', ownerVerified: true, ownerUid: 'mapped-a' }), 'denied');
});

test('restored sessions wait for both role checks before customer fallback', () => {
  assert.equal(route({ ...base, staffPending: true, ownerPending: true }), 'verifying');
  assert.equal(route({ ...base, staffPending: false, ownerPending: false }), 'customer');
});

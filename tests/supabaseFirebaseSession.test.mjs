import test from 'node:test';
import assert from 'node:assert/strict';
import { createFirebaseAccessToken } from '../src/backend/supabase/firebaseSession.ts';
import { ensureSupabaseRole, mergeSupabaseRole } from '../functions/src/auth/supabaseRole.ts';
import { postgresInstant } from '../src/backend/supabase/repositories.ts';

test('uses an existing authenticated token without forcing refresh', async () => {
  const calls = [];
  const current = { uid: 'firebase-a', getIdTokenResult: async force => {
    calls.push(force);
    return { token: 'cached', claims: { role: 'authenticated' } };
  } };
  assert.equal(await createFirebaseAccessToken(current.uid, () => current)(), 'cached');
  assert.deepEqual(calls, [undefined]);
});

test('shares a forced claim refresh and fails closed when the account changes', async () => {
  let current, attempts = 0, complete;
  const forced = new Promise(resolve => { complete = resolve; });
  current = { uid: 'firebase-a', getIdTokenResult: async force => {
    if (!force) return { token: 'old', claims: {} };
    attempts++;
    return forced;
  } };
  const token = createFirebaseAccessToken(current.uid, () => current);
  const requests = [token(), token()];
  const rejected = Promise.all(requests.map(request => assert.rejects(request, /sign-in changed/)));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(attempts, 1);
  current = null;
  complete({ token: 'new', claims: { role: 'authenticated' } });
  await rejected;
});

test('account claim assignment preserves application privileges and refuses conflicting role claims', async () => {
  const initial = { canRefund: true, shopGrants: ['shop-a'] };
  assert.deepEqual(mergeSupabaseRole(initial), { ...initial, role: 'authenticated' });
  assert.throws(() => mergeSupabaseRole({ role: 'owner' }), /conflicting role/);
  let claims = initial, writes = 0;
  const auth = { getUser: async () => ({ customClaims: claims }), setCustomUserClaims: async (_uid, next) => { writes++; claims = next; } };
  await ensureSupabaseRole(auth, 'firebase-a');
  await ensureSupabaseRole(auth, 'firebase-a');
  assert.equal(writes, 1);
  assert.deepEqual(claims, { ...initial, role: 'authenticated' });
});

test('provisions the signed-in account once when a forced refresh still lacks the database role', async () => {
  let provisioned = false;
  let calls = 0;
  const current = { uid: 'firebase-a', getIdTokenResult: async () => provisioned
    ? { token: 'updated', claims: { role: 'authenticated' } }
    : { token: 'verified-account', claims: {} } };
  const token = createFirebaseAccessToken(current.uid, () => current, async value => {
    assert.equal(value, 'verified-account');
    calls++;
    provisioned = true;
  });
  assert.deepEqual(await Promise.all([token(), token()]), ['updated', 'updated']);
  assert.equal(calls, 1);
});

test('maps PostgreSQL fractional timestamps into existing UI domain instants', () => {
  assert.deepEqual(postgresInstant('2026-11-30T17:02:01.123456+00:00'), { seconds: 1796058121, nanoseconds: 123456000 });
});

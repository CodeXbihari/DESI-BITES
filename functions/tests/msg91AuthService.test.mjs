import test from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import { createCustomerOtpHandlers, createMsg91Client, CUSTOMER_OTP_TTL_MS } from '../src/msg91AuthService.ts';

function harness({ sendResult = undefined, verifyResult = 'success', resendResult = undefined, users = new Map(), secrets = { authKey: 'server-secret', templateId: 'server-template' } } = {}) {
  const docs = new Map(), sent = [], resends = [], verified = [], tokenCalls = [], creates = [];
  let at = Timestamp.fromMillis(1_800_000_000_000), nextId = 0;
  const makeRef = path => ({ path, id: path.split('/').at(-1), async get() { const value = docs.get(path); return { exists: value !== undefined, data: () => value }; }, async update(patch) { docs.set(path, { ...docs.get(path), ...patch }); } });
  const db = {
    doc: makeRef,
    collection(path) { return { doc(id) { return makeRef(`${path}/${id ?? `challenge-${String(++nextId).padStart(14, '0')}`}`); } }; },
    async runTransaction(run) {
      const writes = [];
      const tx = { async get(ref) { const value = docs.get(ref.path); return { exists: value !== undefined, data: () => value }; },
        set(ref, value) { writes.push([ref.path, value]); }, update(ref, patch) { writes.push([ref.path, { ...docs.get(ref.path), ...patch }]); } };
      const result = await run(tx); for (const [path, value] of writes) docs.set(path, value); return result;
    },
  };
  const provider = {
    async send(phone, authKey, template) { sent.push({ phone, authKey, template }); if (sendResult instanceof Error) throw sendResult; },
    async verify(phone, code, authKey) { verified.push({ phone, code, authKey }); return typeof verifyResult === 'function' ? verifyResult() : verifyResult; },
    async resend(phone, authKey) { resends.push({ phone, authKey }); if (resendResult instanceof Error) throw resendResult; },
  };
  const auth = {
    async getUserByPhoneNumber(phone) { const user = users.get(phone); if (!user) throw Object.assign(new Error('not found'), { code: 'auth/user-not-found' }); return user; },
    async createUser(input) { creates.push(input); const user = { uid: `new-${creates.length}`, phoneNumber: input.phoneNumber, displayName: input.displayName ?? null, disabled: false }; users.set(input.phoneNumber, user); return user; },
    async createCustomToken(uid) { tokenCalls.push(uid); return `firebase-token-for-${uid}`; },
  };
  const handlers = createCustomerOtpHandlers({ db, auth, secrets: () => secrets, msg91: provider, now: () => at });
  return { handlers, docs, sent, resends, verified, tokenCalls, creates, users, setNow(value) { at = Timestamp.fromMillis(value); }, getNow: () => at.toMillis() };
}
const request = (data, ip = '192.0.2.20') => ({ data, rawRequest: { ip } });
const signup = { phoneNumber: '98765 43210', allowSignup: true, displayName: 'New Customer' };

test('send normalizes Indian phone and returns only server challenge metadata', async () => {
  const h = harness(); const result = await h.handlers.send(request(signup));
  assert.equal(h.sent[0].phone, '+919876543210'); assert.equal(h.sent[0].authKey, 'server-secret');
  assert.deepEqual(Object.keys(result).sort(), ['challengeId', 'expiresInSeconds', 'resendAfterSeconds']);
  assert.equal(result.expiresInSeconds * 1000, CUSTOMER_OTP_TTL_MS);
  const challenge = h.docs.get(`customerOtpChallenges/${result.challengeId}`);
  assert.equal(challenge.phone, '+919876543210');
  assert.equal(challenge.expiresAt.toMillis(), h.getNow() + CUSTOMER_OTP_TTL_MS);
  assert.equal(Object.hasOwn(challenge, 'otp'), false);
});

test('successful verification preserves the existing Firebase UID and existing profile/order data', async () => {
  const phone = '+919876543210', existing = { uid: 'legacy-customer-uid', phoneNumber: phone, displayName: 'Saved profile', disabled: false };
  const h = harness({ users: new Map([[phone, existing]]) });
  h.docs.set('users/legacy-customer-uid', { displayName: 'Saved profile', defaultAddressId: 'home' });
  h.docs.set('orders/order-owned-by-legacy-customer-uid', { customerUid: 'legacy-customer-uid', status: 'placed' });
  const { challengeId } = await h.handlers.send(request(signup));
  const result = await h.handlers.verify(request({ challengeId, code: '123456' }));
  assert.deepEqual(result, { customToken: 'firebase-token-for-legacy-customer-uid' });
  assert.deepEqual(h.tokenCalls, ['legacy-customer-uid']); assert.equal(h.creates.length, 0);
  assert.deepEqual(h.docs.get('users/legacy-customer-uid'), { displayName: 'Saved profile', defaultAddressId: 'home' });
  assert.equal(h.docs.get('orders/order-owned-by-legacy-customer-uid').customerUid, 'legacy-customer-uid');
});

test('a new Firebase customer is created only after valid OTP and only when signup was requested', async () => {
  let valid = false;
  const h = harness({ verifyResult: () => valid ? 'success' : 'invalid' });
  const { challengeId } = await h.handlers.send(request(signup));
  await assert.rejects(h.handlers.verify(request({ challengeId, code: '000000' })), error => error.code === 'invalid-argument');
  assert.equal(h.creates.length, 0); assert.equal(h.tokenCalls.length, 0);
  valid = true;
  const result = await h.handlers.verify(request({ challengeId, code: '123456' }));
  assert.equal(h.creates[0].phoneNumber, '+919876543210'); assert.equal(h.creates[0].displayName, 'New Customer');
  assert.equal(result.customToken, 'firebase-token-for-new-1');
});

test('login does not create a missing Firebase user and does not issue a token', async () => {
  const h = harness(); const { challengeId } = await h.handlers.send(request({ phoneNumber: '9876543210', allowSignup: false }));
  await assert.rejects(h.handlers.verify(request({ challengeId, code: '123456' })), error => error.code === 'failed-precondition');
  assert.equal(h.creates.length, 0); assert.equal(h.tokenCalls.length, 0);
});

test('expired OTP and malformed codes never reach Firebase token issuance', async () => {
  const h = harness(); const { challengeId } = await h.handlers.send(request(signup));
  h.setNow(h.getNow() + CUSTOMER_OTP_TTL_MS + 1);
  await assert.rejects(h.handlers.verify(request({ challengeId, code: '123456' })), error => error.code === 'deadline-exceeded');
  await assert.rejects(h.handlers.verify(request({ challengeId, code: '12a456' })), error => error.code === 'invalid-argument');
  assert.equal(h.verified.length, 0); assert.equal(h.tokenCalls.length, 0);
});

test('failed verification attempts are limited and the challenge is locked', async () => {
  const h = harness({ verifyResult: 'invalid' }); const { challengeId } = await h.handlers.send(request(signup));
  for (let i = 0; i < 5; i++) await assert.rejects(h.handlers.verify(request({ challengeId, code: '000000' })), error => error.code === 'invalid-argument');
  await assert.rejects(h.handlers.verify(request({ challengeId, code: '000000' })), error => error.code === 'resource-exhausted');
  assert.equal(h.verified.length, 5); assert.equal(h.tokenCalls.length, 0);
});

test('send cooldown, per-phone hourly cap and resend cooldown/cap are enforced', async () => {
  const h = harness(); const first = await h.handlers.send(request(signup));
  await assert.rejects(h.handlers.send(request(signup)), error => error.code === 'resource-exhausted');
  h.setNow(h.getNow() + 31_000);
  await h.handlers.resend(request({ challengeId: first.challengeId }));
  h.setNow(h.getNow() + 31_000); await h.handlers.resend(request({ challengeId: first.challengeId }));
  h.setNow(h.getNow() + 31_000);
  await assert.rejects(h.handlers.resend(request({ challengeId: first.challengeId })), error => error.code === 'resource-exhausted');
  for (let i = 1; i < 5; i++) { h.setNow(h.getNow() + 31_000); await h.handlers.send(request(signup)); }
  h.setNow(h.getNow() + 31_000);
  await assert.rejects(h.handlers.send(request(signup)), error => error.code === 'resource-exhausted');
});

test('source-IP hourly send limit is enforced across distinct synthetic phone numbers', async () => {
  const h = harness();
  for (let index = 0; index < 20; index++) {
    await h.handlers.send(request({ phoneNumber: String(9000000000 + index), allowSignup: false }));
    h.setNow(h.getNow() + 31_000);
  }
  await assert.rejects(h.handlers.send(request({ phoneNumber: '9000000020', allowSignup: false })), error => error.code === 'resource-exhausted');
  assert.equal(h.sent.length, 20);
});

test('missing MSG91 secrets fail before storing a challenge or calling the provider', async () => {
  const h = harness({ secrets: { authKey: '', templateId: '' } });
  await assert.rejects(h.handlers.send(request(signup)), error => error.code === 'failed-precondition');
  assert.equal(h.sent.length, 0);
  assert.equal([...h.docs.keys()].some(key => key.startsWith('customerOtpChallenges/')), false);
});

test('malformed or failed MSG91 HTTP responses are rejected even when HTTP status is 200', async () => {
  const client = createMsg91Client(async () => new Response(JSON.stringify({ type: 'error', message: 'bad auth or invalid template' }), { status: 200 }));
  await assert.rejects(client.send('+919876543210', 'secret', 'template'), error => error.code === 'unavailable');
  assert.equal(await client.verify('+919876543210', '111111', 'secret'), 'invalid');
  const expired = createMsg91Client(async () => new Response(JSON.stringify({ type: 'error', message: 'OTP expired' }), { status: 200 }));
  assert.equal(await expired.verify('+919876543210', '111111', 'secret'), 'expired');
  const malformed = createMsg91Client(async () => new Response('not-json', { status: 200 }));
  await assert.rejects(malformed.verify('+919876543210', '111111', 'secret'), error => error.code === 'unavailable');
  await assert.rejects(malformed.resend('+919876543210', 'secret'), error => error.code === 'unavailable');
  const unauthorized = createMsg91Client(async () => new Response(JSON.stringify({ type: 'error', message: 'Invalid authkey' }), { status: 401 }));
  await assert.rejects(unauthorized.verify('+919876543210', '111111', 'secret'), error => error.code === 'unavailable');
});

test('historical staff and owner audience selected the Firebase phone provider (6da2b57 fixture)', async () => {
  const { otpProviderForAudience } = await import('../../src/services/authStrategy.ts');
  assert.equal(otpProviderForAudience('customer'), 'msg91-custom-token');
  assert.equal(otpProviderForAudience('staff'), 'firebase-phone');
  const native = await (await import('node:fs/promises')).readFile(new URL('../../tests/fixtures/legacy/authService.ts.snapshot', import.meta.url), 'utf8');
  const web = await (await import('node:fs/promises')).readFile(new URL('../../tests/fixtures/legacy/authService.web.ts.snapshot', import.meta.url), 'utf8');
  assert.match(native, /sdk\.signInWithPhoneNumber\(auth, phone\)/);
  assert.match(web, /signInWithPhoneNumber\(auth, phone, verifier\)/);
  assert.match(native, /sdk\.signInWithCustomToken\(auth, result\.customToken\)/);
  assert.match(web, /signInWithFirebaseCustomToken\(auth, result\.data\.customToken\)/);
});

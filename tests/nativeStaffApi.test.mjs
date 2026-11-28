import test from 'node:test';
import assert from 'node:assert/strict';
import { invokeNativeCallable } from '../src/features/staff/nativeCallable.ts';

const readiness = { version: 1, ready: true, applicationId: 'com.desi.app.stage1', projectId: 'demo-desiibites-stage1',
  transport: 'usb', host: '127.0.0.1', authPort: 9099, firestorePort: 8080, functionsPort: 5001, authConnected: true, firestoreConnected: true };

test('native callable sends Firebase callable envelope and current Firebase ID token', async () => {
  let request;
  const result = await invokeNativeCallable('staffManage', { shopId: 'demo-desi-bites', op: 'orders' },
    () => ({ uid: 'delivery-1', getIdToken: async () => 'firebase-signed-token' }),
    async (url, init) => { request = { url, init }; return new Response(JSON.stringify({ result: { orders: [] } }), { status: 200 }); }, readiness, async () => 'opaque-app-check-token');
  assert.deepEqual(result, { orders: [] });
  assert.equal(request.url, 'http://127.0.0.1:5001/demo-desiibites-stage1/us-central1/staffManage');
  assert.equal(request.init.headers.Authorization, 'Bearer firebase-signed-token');
  assert.equal(request.init.headers['X-Firebase-AppCheck'], 'opaque-app-check-token');
  assert.deepEqual(JSON.parse(request.init.body), { data: { shopId: 'demo-desi-bites', op: 'orders' } });
});

test('native customer ordering callables use the same authenticated Stage 1 backend', async () => {
  const calls = [];
  for (const functionName of ['createCustomerQuote', 'confirmCustomerOrder', 'getCustomerOrder']) {
    const value = await invokeNativeCallable(functionName, { orderId: 'order-a' },
      () => ({ uid: 'customer-a', getIdToken: async () => 'customer-firebase-token' }),
      async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ result: { functionName } }), { status: 200 });
      }, readiness, async () => 'opaque-app-check-token');
    assert.deepEqual(value, { functionName });
  }
  assert.equal(calls.length, 3);
  for (const call of calls) {
    assert.match(call.url, /^http:\/\/127\.0\.0\.1:5001\/demo-desiibites-stage1\/us-central1\//);
    assert.equal(call.init.headers.Authorization, 'Bearer customer-firebase-token');
    assert.equal(call.init.headers['X-Firebase-AppCheck'], 'opaque-app-check-token');
  }
});

test('native callable fails closed without auth and maps backend permission errors', async () => {
  await assert.rejects(invokeNativeCallable('adminManage', {}, () => null, fetch, readiness), { code: 'functions/unauthenticated' });
  await assert.rejects(invokeNativeCallable('staffManage', {}, () => ({ uid: 'staff', getIdToken: async () => 'token' }),
    async () => new Response(JSON.stringify({ error: { status: 'PERMISSION_DENIED', message: 'Membership revoked.' } }), { status: 403 }), readiness, async () => 'opaque-app-check-token'),
  error => error.code === 'functions/permission-denied' && /revoked/.test(error.message));
});

test('native callable rejects changed auth identity and invalid readiness', async () => {
  let reads = 0;
  await assert.rejects(invokeNativeCallable('staffManage', {}, () => ({ uid: ++reads === 1 ? 'a' : 'b', getIdToken: async () => 'token' }),
    async () => { throw new Error('Must not invoke'); }, readiness), /sign-in changed/i);
  await assert.rejects(invokeNativeCallable('staffManage', {}, () => null, fetch, { ...readiness, functionsPort: 5002 }), /readiness|endpoints/i);
});

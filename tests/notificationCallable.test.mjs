import test from 'node:test';
import assert from 'node:assert/strict';
import { invokeNotificationCallable } from '../src/services/notificationCallable.ts';

test('notification callable uses the verified Firebase ID token and does not accept caller-supplied identity', async () => {
  let request;
  const result = await invokeNotificationCallable('desi-bytes-example', 'firebase-id-token-that-is-long-enough', { op: 'register', token: 'device-fcm-token-value-long', platform: 'android' }, async (url, init) => {
    request = { url, init }; return new Response(JSON.stringify({ result: { registered: true } }), { status: 200 });
  });
  assert.deepEqual(result, { registered: true });
  assert.equal(request.url, 'https://us-central1-desi-bytes-example.cloudfunctions.net/notificationManage');
  assert.equal(request.init.headers.Authorization, 'Bearer firebase-id-token-that-is-long-enough');
  const body = JSON.parse(request.init.body);
  assert.deepEqual(body.data, { op: 'register', token: 'device-fcm-token-value-long', platform: 'android' });
  assert.equal(Object.hasOwn(body.data, 'uid'), false);
});

test('notification callable rejects emulator projects, weak auth and forged event operations before network access', async () => {
  let calls = 0; const fetcher = async () => { calls += 1; return new Response('{}', { status: 200 }); };
  await assert.rejects(invokeNotificationCallable('demo-desi-bites-stage5-test', 'x'.repeat(30), { op: 'getPreferences' }, fetcher), /local emulator/);
  await assert.rejects(invokeNotificationCallable('desi-bytes-example', 'short', { op: 'getPreferences' }, fetcher), /Sign in/);
  await assert.rejects(invokeNotificationCallable('desi-bytes-example', 'x'.repeat(30), { op: 'clientEvent', event: 'order_completed' }, fetcher), /Invalid notification request/);
  assert.equal(calls, 0);
});

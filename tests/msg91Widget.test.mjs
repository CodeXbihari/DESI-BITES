import assert from 'node:assert/strict';
import { test } from 'node:test';
import { msg91Widget } from '../supabase/functions/desii-firebase-auth/msg91-widget.ts';

const config = { widgetId: 'test-widget', tokenAuth: 'test-token', authKey: 'test-key' };
const phone = '+919876543210';

test('widget preserves provider request IDs and confirms the phone with the account Authkey', async t => {
  const responses = ['send-id', 'retry-id', 'opaque-access-token', phone.slice(1)];
  const calls = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ type: 'success', message: responses.shift() }));

  const sent = await msg91Widget(config, 'send', phone);
  const resent = await msg91Widget(config, 'resend', phone, sent.requestId);
  assert.deepEqual(await msg91Widget(config, 'verify', phone, resent.requestId, '012345'), { status: 'success' });
  assert.deepEqual(calls.mock.calls.map(({ arguments: [url] }) => new URL(url).pathname.split('/').at(-1)),
    ['sendOtp', 'retryOtp', 'verifyOtp', 'verifyAccessToken']);
  const bodies = calls.mock.calls.map(({ arguments: [, options] }) => JSON.parse(options.body));
  assert.deepEqual(bodies, [
    { widgetId: config.widgetId, tokenAuth: config.tokenAuth, identifier: phone.slice(1) },
    { widgetId: config.widgetId, tokenAuth: config.tokenAuth, reqId: 'send-id' },
    { widgetId: config.widgetId, tokenAuth: config.tokenAuth, reqId: 'retry-id', otp: '012345' },
    { 'access-token': 'opaque-access-token' },
  ]);
  assert.equal(calls.mock.calls.at(-1).arguments[1].headers.authkey, config.authKey);
});

test('widget rejects a wrong OTP and a token that verifies a different phone', async t => {
  const responses = [
    { type: 'error', message: 'Invalid OTP' },
    { type: 'success', message: 'opaque-access-token' },
    { type: 'success', message: '919000000000' },
  ];
  const calls = t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  assert.deepEqual(await msg91Widget(config, 'verify', phone, 'request-id', '012345'), { status: 'invalid' });
  assert.equal(calls.mock.callCount(), 1);
  await assert.rejects(msg91Widget(config, 'verify', phone, 'request-id', '012345'), /could not confirm/);
});

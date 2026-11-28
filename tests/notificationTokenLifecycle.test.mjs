import test from 'node:test';
import assert from 'node:assert/strict';
import { replaceNotificationTokens } from '../src/services/notificationTokenLifecycle.ts';

test('token refresh registers the replacement before unregistering all stale tokens', async () => {
  const tokens = new Set(['prior-a', 'prior-b']);
  const events = [];
  await replaceNotificationTokens(tokens, 'current', async token => { events.push(`register:${token}`); }, async token => { events.push(`unregister:${token}`); });
  assert.deepEqual(events, ['register:current', 'unregister:prior-a', 'unregister:prior-b']);
  assert.deepEqual([...tokens], ['current']);
});

test('failed replacement registration keeps prior tokens available for logout cleanup', async () => {
  const tokens = new Set(['prior']);
  await assert.rejects(replaceNotificationTokens(tokens, 'replacement', async () => { throw new Error('registration failed'); }, async () => {}), /registration failed/);
  assert.deepEqual([...tokens], ['prior']);
});

test('failed stale-token removal retains both registrations for a later cleanup attempt', async () => {
  const tokens = new Set(['prior']);
  await assert.rejects(replaceNotificationTokens(tokens, 'replacement', async () => {}, async () => { throw new Error('removal failed'); }), /removal failed/);
  assert.deepEqual([...tokens].sort(), ['prior', 'replacement']);
});

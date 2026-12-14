import test from 'node:test';
import assert from 'node:assert/strict';
import { stagingAuthErrorMessage } from '../src/staging/authError.ts';

test('staging sign-in explains invalid credentials without exposing provider text', () => {
  assert.match(stagingAuthErrorMessage({ status: 400, message: 'Invalid login credentials' }), /password does not match/);
  assert.doesNotMatch(stagingAuthErrorMessage({ status: 400, message: 'Invalid login credentials; internal trace token=secret' }), /secret|trace token/);
});

test('staging sign-in reports rate limit, outage and network failures distinctly', () => {
  assert.match(stagingAuthErrorMessage({ status: 429 }), /rate limited/);
  assert.match(stagingAuthErrorMessage({ status: 503 }), /temporarily unavailable/);
  assert.match(stagingAuthErrorMessage(new TypeError('Failed to fetch')), /Could not reach staging Supabase/);
});

test('unknown auth failures stay generic and never echo provider details', () => {
  const message = stagingAuthErrorMessage({ status: 403, message: 'private response content' });
  assert.match(message, /could not be completed/i);
  assert.doesNotMatch(message, /private response/);
});

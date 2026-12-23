import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedOrigins, isAllowedOrigin } from '../supabase/functions/_shared/originPolicy.ts';

test('payment Edge Function allows each explicitly configured production web origin', () => {
  const origins = allowedOrigins(' https://desiibitescafe.in,https://www.desiibitescafe.in ,,');
  assert.equal(isAllowedOrigin(origins, 'https://desiibitescafe.in'), true);
  assert.equal(isAllowedOrigin(origins, 'https://www.desiibitescafe.in'), true);
  assert.equal(isAllowedOrigin(origins, 'https://attacker.example'), false);
  assert.equal(isAllowedOrigin(origins, null), false);
  assert.equal(allowedOrigins(undefined).size, 0);
});

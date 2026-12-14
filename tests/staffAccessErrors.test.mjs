import test from 'node:test';
import assert from 'node:assert/strict';
import { isDefinitiveNonDeliveryMembership as absent } from '../src/features/staff/staffAccessErrors.ts';

test('only explicit role denial before access verification resolves to non-delivery', () => {
  assert.equal(absent({ code: 'functions/permission-denied' }, false), true);
  assert.equal(absent({ code: 'functions/permission-denied' }, true), false);
});

test('network, auth and PostgREST failures never fall through to customer routing', () => {
  for (const code of ['functions/unauthenticated', '42501', 'PGRST301', 'ECONNRESET', undefined]) {
    assert.equal(absent(code ? { code } : new Error('Network error'), false), false);
  }
});

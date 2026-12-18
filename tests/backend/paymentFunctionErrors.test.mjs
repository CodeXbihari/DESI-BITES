import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentFunctionErrorMessage } from '../../src/backend/supabase/paymentFunctionErrors.ts';

test('shows the safe payment function message from a Response-like Android context', async () => {
  const error = { message: 'Edge Function returned a non-2xx status code', context: {
    status: 503, json: async () => ({ message: 'Razorpay is not configured for this environment.' }),
  } };
  assert.equal(await paymentFunctionErrorMessage(error), 'Razorpay is not configured for this environment.');
});

test('maps an unavailable function response to a safe actionable message', async () => {
  const error = { message: 'Edge Function returned a non-2xx status code', context: {
    status: 404, json: async () => { throw new Error('empty response'); },
  } };
  assert.match(await paymentFunctionErrorMessage(error), /payment service is unavailable/i);
});

test('does not expose credential-like function messages or arbitrary response text', async () => {
  const error = { message: 'Edge Function returned a non-2xx status code', context: {
    status: 502, json: async () => ({ message: 'secret: raw-provider-value' }),
    text: async () => 'authorization: raw-provider-value',
  } };
  assert.match(await paymentFunctionErrorMessage(error), /could not prepare this payment/i);
});

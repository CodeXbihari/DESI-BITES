import test from 'node:test';
import assert from 'node:assert/strict';
import { unwrapPaymentFunctionResponse } from '../../src/backend/supabase/roleTransport.ts';

test('missing Razorpay Edge Function returns a specific unavailable error', () => {
  const error = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    context: new Response(null, { status: 404 }),
  });
  assert.throws(
    () => unwrapPaymentFunctionResponse({ data: null, error }),
    value => value.code === 'payment-service-unavailable'
      && /Razorpay payment service is not deployed/.test(value.message)
      && /history, reconciliation, and refunds are unavailable/.test(value.message),
  );
});

test('non-404 payment function errors are preserved', () => {
  const error = Object.assign(new Error('Payment service rejected the request'), {
    code: 'payment-denied',
    context: new Response(null, { status: 403 }),
  });
  assert.throws(
    () => unwrapPaymentFunctionResponse({ data: null, error }),
    value => value.code === 'payment-denied' && value.message === 'Payment service rejected the request',
  );
});

test('successful payment function data is returned unchanged', () => {
  const data = { payments: [], nextCursor: null, more: false };
  assert.equal(unwrapPaymentFunctionResponse({ data, error: null }), data);
});

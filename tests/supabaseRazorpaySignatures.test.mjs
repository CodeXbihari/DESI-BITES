import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyRazorpaySignature } from '../supabase/functions/desii-razorpay/signatures.mjs';

test('accepts only the exact signed webhook bytes and server order/payment pair', () => {
  const secret='deterministic-unit-test-key';
  const source=Buffer.from('{"a": 1}');
  const sign = value => createHmac('sha256',secret).update(value).digest('hex');
  assert.equal(verifyRazorpaySignature(secret,source,sign(source)),true);
  assert.equal(verifyRazorpaySignature(secret,Buffer.from('{"a":1}'),sign(source)),false);
  assert.equal(verifyRazorpaySignature(secret,'order_A|pay_B',sign('order_A|pay_B')),true);
  assert.equal(verifyRazorpaySignature(secret,'order_A|pay_C',sign('order_A|pay_B')),false);
  assert.equal(verifyRazorpaySignature(secret,source,'not-a-signature'),false);
});

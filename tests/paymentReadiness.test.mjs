import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const screen = readFileSync(new URL('../src/screens/PaymentScreen.tsx', import.meta.url), 'utf8');

test('payment preview never reports success or advances an unpaid order', () => {
  assert.match(screen, /Payments are not available yet/);
  assert.match(screen, /No payment was taken/);
  assert.match(screen, /order remains unpaid/);
  assert.doesNotMatch(screen, /Payment Successful|paid successfully|onPaymentSuccess\(\)|setTimeout\(/);
});

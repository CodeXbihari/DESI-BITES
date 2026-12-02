import test from 'node:test';
import assert from 'node:assert/strict';
import { createRefundPaymentHandler, refundPayment } from '../src/payments/paymentService.ts';

function fakeDb(seed = {}) {
  const docs = new Map(Object.entries(seed).map(([key, value]) => [key, structuredClone(value)]));
  const ref = path => ({ path, get: async () => snapshot(docs.get(path)), update: async data => { docs.set(path, merge(docs.get(path), data)); } });
  return {
    docs,
    doc: ref,
    async runTransaction(run) {
      const writes = [];
      const tx = {
        get: async reference => snapshot(docs.get(reference.path)),
        create: (reference, data) => writes.push({ type: 'create', path: reference.path, data: structuredClone(data) }),
        update: (reference, data) => writes.push({ type: 'update', path: reference.path, data: structuredClone(data) }),
        set: (reference, data) => writes.push({ type: 'set', path: reference.path, data: structuredClone(data) }),
      };
      const result = await run(tx);
      for (const write of writes) {
        if (write.type === 'create' && docs.has(write.path)) throw new Error('already exists');
        docs.set(write.path, write.type === 'set' ? write.data : merge(docs.get(write.path), write.data));
      }
      return result;
    },
  };
}
function merge(previous = {}, update = {}) {
  const result = structuredClone(previous);
  for (const [key, value] of Object.entries(update)) {
    const parts = key.split('.'); let target = result;
    for (const part of parts.slice(0, -1)) target = target[part] ??= {};
    target[parts.at(-1)] = structuredClone(value);
  }
  return result;
}
function snapshot(value) { return { exists: value !== undefined, data: () => structuredClone(value) }; }
function fixture() {
  const db = fakeDb({
    'paymentIntents/intent_123456': { customerUid: 'customer_1', shopId: 'shop_1', quoteId: 'quote_1', orderId: 'order_1', providerId: 'razorpay', providerPaymentId: 'pay_123456', providerOrderId: 'order_123456', amountPaise: 10000, currency: 'INR', status: 'paid', refundedAmountPaise: 0, reservedRefundAmountPaise: 0 },
    'orders/order_1': { payment: { status: 'paid' } },
    'shops/shop_1/members/owner_1': { role: 'owner', active: true },
  });
  let providerCalls = 0;
  const gateway = { providerId: 'razorpay', refund: async ({ amountPaise }) => { providerCalls += 1; return { providerRefundId: `rfnd_${providerCalls}1234`, state: 'refunded', amountPaise }; } };
  return { db, gateway, providerCalls: () => providerCalls };
}

test('refund ledger accepts partial refunds, prevents over-refund, and closes the order payment only when fully refunded', async () => {
  const { db, gateway, providerCalls } = fixture();
  const first = await refundPayment(db, gateway, { intentId: 'intent_123456', amountPaise: 3000, idempotencyKey: 'refund_a' });
  assert.equal(first.state, 'refunded');
  assert.equal(db.docs.get('paymentIntents/intent_123456').refundedAmountPaise, 3000);
  assert.equal(db.docs.get('paymentIntents/intent_123456').status, 'paid');
  assert.equal(db.docs.get('orders/order_1').payment.status, 'paid');
  await assert.rejects(refundPayment(db, gateway, { intentId: 'intent_123456', amountPaise: 7001, idempotencyKey: 'refund_over' }), /exceeds/);
  const full = await refundPayment(db, gateway, { intentId: 'intent_123456', amountPaise: 7000, idempotencyKey: 'refund_b' });
  assert.equal(full.state, 'refunded');
  assert.equal(db.docs.get('paymentIntents/intent_123456').status, 'refunded');
  assert.equal(db.docs.get('paymentIntents/intent_123456').refundedAmountPaise, 10000);
  assert.equal(db.docs.get('orders/order_1').payment.status, 'refunded');
  assert.equal(providerCalls(), 2);
});

test('refund retries are idempotent and reject reusing a key with a different amount', async () => {
  const { db, gateway, providerCalls } = fixture();
  const input = { intentId: 'intent_123456', amountPaise: 2500, idempotencyKey: 'refund_repeat' };
  const first = await refundPayment(db, gateway, input);
  const retry = await refundPayment(db, gateway, input);
  assert.equal(retry.state, 'processed');
  assert.equal(providerCalls(), 1);
  await assert.rejects(refundPayment(db, gateway, { ...input, amountPaise: 2000 }), /different amount/);
  assert.equal(db.docs.get('paymentIntents/intent_123456').refundedAmountPaise, 2500);
  assert.equal(first.providerRefundId, retry.providerRefundId);
});

test('owner refund endpoint checks active server-side owner membership', async () => {
  const { db, gateway, providerCalls } = fixture();
  const handler = createRefundPaymentHandler(db, gateway);
  await assert.rejects(handler({ auth: { uid: 'customer_1' }, data: { intentId: 'intent_123456', amountPaise: 1000, idempotencyKey: 'refund_nope' } }), error => error.code === 'permission-denied');
  assert.equal(providerCalls(), 0);
  const result = await handler({ auth: { uid: 'owner_1' }, data: { intentId: 'intent_123456', amountPaise: 1000, idempotencyKey: 'refund_owner' } });
  assert.equal(result.state, 'refunded');
  assert.equal(providerCalls(), 1);
});

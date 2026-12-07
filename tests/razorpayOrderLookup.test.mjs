import assert from 'node:assert/strict';
import test from 'node:test';
import { findProviderOrderByReceipt, ProviderOrderLookupError } from '../supabase/functions/desii-razorpay/orderLookup.mjs';

const createdAt = '2026-12-07T10:00:00.000Z';

test('finds an existing receipt with documented date filters and pagination', async () => {
  const requests = [];
  const pages = [
    { items: Array.from({ length: 100 }, (_, i) => ({ receipt: `other-${i}` })) },
    { items: [{ id: 'order_found', receipt: 'stable-receipt', amount: 500, currency: 'INR' }] },
  ];
  const order = await findProviderOrderByReceipt({
    receipt: 'stable-receipt',
    createdAt,
    now: Date.parse('2026-12-07T10:05:00.000Z'),
    listOrders: async params => { requests.push(params); return pages.shift(); },
  });

  assert.equal(order.id, 'order_found');
  assert.deepEqual(requests, [
    { from: 1796637540, to: 1796637900, count: 100, skip: 0 },
    { from: 1796637540, to: 1796637900, count: 100, skip: 100 },
  ]);
  assert.ok(requests.every(({ receipt: unsupported }) => unsupported === undefined));
});

test('returns null when no prior order exists in the full window', async () => {
  const order = await findProviderOrderByReceipt({
    receipt: 'stable-receipt', createdAt, now: Date.parse('2026-12-07T10:05:00.000Z'),
    listOrders: async () => ({ items: [{ receipt: 'other-receipt' }] }),
  });
  assert.equal(order, null);
});

test('fails closed when duplicate receipt matches are returned', async () => {
  await assert.rejects(findProviderOrderByReceipt({
    receipt: 'stable-receipt', createdAt,
    listOrders: async () => ({ items: [
      { id: 'order_1', receipt: 'stable-receipt' },
      { id: 'order_2', receipt: 'stable-receipt' },
    ] }),
  }), error => error instanceof ProviderOrderLookupError && error.status === 409);
});

test('fails closed instead of creating another order after the lookup page bound', async () => {
  let calls = 0;
  await assert.rejects(findProviderOrderByReceipt({
    receipt: 'stable-receipt', createdAt,
    listOrders: async () => { calls += 1; return { items: Array.from({ length: 100 }, () => ({ receipt: 'other' })) }; },
  }), /could not be located safely/);
  assert.equal(calls, 20);
});

test('rejects missing timestamps or unavailable listing responses', async () => {
  await assert.rejects(findProviderOrderByReceipt({ receipt: 'stable-receipt', createdAt: 'invalid', listOrders() {} }), /cannot be reconciled safely/);
  await assert.rejects(findProviderOrderByReceipt({ receipt: 'stable-receipt', createdAt, listOrders: async () => ({}) }), /order history is unavailable/);
});

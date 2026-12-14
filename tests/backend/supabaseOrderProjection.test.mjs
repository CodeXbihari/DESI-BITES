import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseRepositories } from '../../src/backend/supabase/repositories.ts';

const timestamp = '2026-12-08T12:50:07.641618Z';
function orderRow(paymentFields = {}) {
  return {
    id: 'synthetic-order', shop_id: 'qa3-restaurant', customer_uid: 'customer-a',
    fulfillment: 'pickup', status: 'placed', status_version: 1, payment_status: 'paid',
    subtotal_paise: 20000, discount_paise: 0, delivery_fee_paise: 0, total_paise: 20000,
    address_snapshot: null, estimated_pickup_at: null, pickup_status: null,
    created_at: timestamp, updated_at: timestamp,
    order_items: [
      { position: 1, menu_item_id: 'dish-1', name_snapshot: 'Synthetic Dish 1', image_asset_key: 'dish-1', unit_price_paise: 6000, quantity: 1, line_total_paise: 6000, menu_revision: 1 },
      { position: 2, menu_item_id: 'dish-2', name_snapshot: 'Synthetic Dish 2', image_asset_key: 'dish-2', unit_price_paise: 7000, quantity: 2, line_total_paise: 14000, menu_revision: 1 },
    ],
    delivery_assignments: [],
    ...paymentFields,
  };
}

function clientWithOrder(row) {
  const query = {
    select() { return this; },
    eq() { return this; },
    order() { return this; },
    limit() { return this; },
    then(resolve) { return Promise.resolve({ data: [row], error: null }).then(resolve); },
  };
  return { from(table) { assert.equal(table, 'orders'); return query; } };
}

test('Razorpay orders remain readable when the excluded COD column is absent', async () => {
  const { repository } = createSupabaseRepositories(clientWithOrder(orderRow()), 'customer-a', () => 'customer-a');
  const [result] = await repository.orders.mine('qa3-restaurant');
  assert.equal(result.id, 'synthetic-order');
  assert.equal(result.data.payment.status, 'paid');
  assert.equal(Object.hasOwn(result.data.payment, 'method'), false);
  assert.equal(result.data.totalPaise, 20000);
  assert.equal(result.data.items.length, 2);
});

test('known Razorpay payment method is preserved and invalid methods are rejected', async () => {
  const razorpay = createSupabaseRepositories(clientWithOrder(orderRow({ payment_method: 'razorpay' })), 'customer-a', () => 'customer-a').repository;
  assert.equal((await razorpay.orders.mine('qa3-restaurant'))[0].data.payment.method, 'razorpay');

  const invalid = createSupabaseRepositories(clientWithOrder(orderRow({ payment_method: null })), 'customer-a', () => 'customer-a').repository;
  await assert.rejects(invalid.orders.mine('qa3-restaurant'), /payment method is invalid/);
});

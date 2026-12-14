import test from 'node:test';
import assert from 'node:assert/strict';
import { customerCartKey, decodeCustomerCart, encodeCustomerCart } from '../src/services/cartPersistence.ts';

const sample = [{ product: { id: 'qa3-item-1', name: 'Synthetic Dish', price: 60, image: 'menu/synthetic-1.jpg', weight: '1 serving' }, quantity: 2 }];

test('cart snapshots restore only for the same signed-in account', () => {
  const saved = encodeCustomerCart('qa3-customer-a', sample);
  assert.deepEqual(decodeCustomerCart(saved, 'qa3-customer-a'), sample);
  assert.equal(decodeCustomerCart(saved, 'qa3-customer-b'), null);
  assert.match(customerCartKey('qa3-customer-a'), /qa3-customer-a$/);
});

test('full menu product snapshots persist only the stable cart fields', () => {
  const product = { ...sample[0].product, category: 'street_food', originalPrice: 70,
    rating: 4.8, ratingCount: 120, isVeg: true, description: 'Display-only metadata' };
  const saved = encodeCustomerCart('qa3-customer-a', [{ product, quantity: 1 }]);
  const decoded = decodeCustomerCart(saved, 'qa3-customer-a');
  assert.deepEqual(decoded, [{ product: sample[0].product, quantity: 1 }]);
  assert.doesNotMatch(saved, /category|ratingCount|description/);
});

test('missing snapshots start empty and malformed snapshots are rejected', () => {
  assert.deepEqual(decodeCustomerCart(null, 'qa3-customer-a'), []);
  assert.equal(decodeCustomerCart('{broken', 'qa3-customer-a'), null);
  assert.equal(decodeCustomerCart(JSON.stringify({ version: 2, ownerUid: 'qa3-customer-a', items: sample }), 'qa3-customer-a'), null);
  assert.equal(decodeCustomerCart('x'.repeat(128_001), 'qa3-customer-a'), null);
});

test('cart snapshots reject duplicate ids, injected fields and invalid quantities', () => {
  assert.throws(() => encodeCustomerCart('qa3-customer-a', [...sample, ...sample]));
  assert.throws(() => encodeCustomerCart('qa3-customer-a', [{ ...sample[0], quantity: 0 }]));
  assert.throws(() => encodeCustomerCart('qa3-customer-a', [{ ...sample[0], quantity: 100 }]));
  const injected = JSON.parse(encodeCustomerCart('qa3-customer-a', sample));
  injected.items[0].product.owner = true;
  assert.equal(decodeCustomerCart(JSON.stringify(injected), 'qa3-customer-a'), null);
});

test('account keys reject unsafe or empty identities', () => {
  assert.throws(() => customerCartKey(''));
  assert.throws(() => customerCartKey('../other-account'));
});

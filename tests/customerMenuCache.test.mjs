import test from 'node:test';
import assert from 'node:assert/strict';
import { readCustomerMenuCache, writeCustomerMenuCache } from '../src/services/customerMenuCache.ts';

function storageWith(value = null) {
  const values = new Map(value === null ? [] : [['@desi_customer_menu_v1:shop-a', value]]);
  return {
    values,
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, next) { values.set(key, next); },
    async removeItem(key) { values.delete(key); },
  };
}

const menu = [{ id: 'item-1', name: 'Rice', category: 'Meals', description: 'Rice bowl', price: 99,
  isVeg: true, available: true, availabilityNote: '', image: 'file://menu.jpg' }];

test('customer menu cache stores asset keys and restores resolved images for the same shop', async () => {
  const storage = storageWith();
  await writeCustomerMenuCache(storage, 'shop-a', menu, uri => uri === 'file://menu.jpg' ? 'assets/rice.jpg' : undefined, 1000);
  const raw = storage.values.get('@desi_customer_menu_v1:shop-a');
  assert.ok(raw.includes('assets/rice.jpg'));
  assert.ok(!raw.includes('file://menu.jpg'));
  const restored = await readCustomerMenuCache(storage, 'shop-a', key => `resolved:${key}`, 1200);
  assert.deepEqual(restored, [{ ...menu[0], image: 'resolved:assets/rice.jpg' }]);
  assert.equal(await readCustomerMenuCache(storage, 'shop-b', key => key, 1200), null);
});

test('customer menu cache rejects expired, malformed and invalid menu snapshots', async () => {
  const storage = storageWith(JSON.stringify({ version: 1, shopId: 'shop-a', savedAt: 0, items: [] }));
  assert.equal(await readCustomerMenuCache(storage, 'shop-a', key => key, 8 * 24 * 60 * 60 * 1000), null);
  storage.values.set('@desi_customer_menu_v1:shop-a', JSON.stringify({ version: 1, shopId: 'shop-a', savedAt: 1000, items: [{ ...menu[0], price: -1, imageAssetKey: 'assets/rice.jpg' }] }));
  assert.equal(await readCustomerMenuCache(storage, 'shop-a', key => key, 1200), null);
});

test('customer menu cache skips snapshots when image assets cannot be mapped safely', async () => {
  const storage = storageWith();
  await writeCustomerMenuCache(storage, 'shop-a', menu, () => undefined, 1000);
  assert.equal(storage.values.size, 0);
});

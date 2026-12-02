import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpsError } from 'firebase-functions/v2/https';
import { createAdminHandler, validateAdminCategoryCreate, validateAdminMenuCreate, validateAdminMenuPatch, validateAdminShopPatch, validateAdminTransition } from '../src/adminService.ts';

test('Admin decision and kitchen progression permits accept or reject, then only the next state', () => {
  assert.equal(validateAdminTransition('placed', 'accepted'), 'accepted');
  assert.equal(validateAdminTransition('placed', 'rejected'), 'rejected');
  assert.equal(validateAdminTransition('accepted', 'preparing'), 'preparing');
  assert.equal(validateAdminTransition('preparing', 'packed'), 'packed');
  assert.equal(validateAdminTransition('packed', 'food_ready'), 'food_ready');
  for (const [from, to] of [['placed', 'preparing'], ['accepted', 'packed'], ['preparing', 'food_ready'], ['food_ready', 'placed'], ['rejected', 'accepted']]) {
    assert.throws(() => validateAdminTransition(from, to), HttpsError);
  }
});

test('new menu item contract requires an existing category reference and valid complete fields', () => {
  assert.deepEqual(validateAdminMenuCreate({ name: 'Owner supplied dish', description: 'Description', pricePaise: 1250,
    availabilityNote: '', isVeg: true, available: false, categoryId: 'existing-category' }),
  { name: 'Owner supplied dish', description: 'Description', pricePaise: 1250,
    availabilityNote: '', isVeg: true, available: false, categoryId: 'existing-category' });
  for (const patch of [
    { name: '', description: '', pricePaise: 100, availabilityNote: '', isVeg: true, available: false, categoryId: 'category' },
    { name: 'Dish', description: '', pricePaise: 0, availabilityNote: '', isVeg: true, available: false, categoryId: 'category' },
    { name: 'Dish', description: '', pricePaise: 100.5, availabilityNote: '', isVeg: true, available: false, categoryId: 'category' },
    { name: 'Dish', description: '', pricePaise: 100, availabilityNote: '', isVeg: 'yes', available: false, categoryId: 'category' },
    { name: 'Dish', description: '', pricePaise: 100, availabilityNote: '', isVeg: true, available: false, categoryId: '../foreign' },
  ]) assert.throws(() => validateAdminMenuCreate(patch));
});

test('new category contract accepts only an owner-entered name and existing image key', () => {
  assert.deepEqual(validateAdminCategoryCreate({ name: 'Drinks', imageAssetKey: 'approved-image.jpg' }),
    { name: 'Drinks', imageAssetKey: 'approved-image.jpg' });
  assert.throws(() => validateAdminCategoryCreate({ name: ' ', imageAssetKey: 'approved-image.jpg' }));
  assert.throws(() => validateAdminCategoryCreate({ name: 'Drinks', imageAssetKey: '' }));
  assert.throws(() => validateAdminCategoryCreate({ name: 'Drinks', imageAssetKey: 'approved-image.jpg', sortOrder: 100 }));
});

test('Admin menu patches accept editable fields and reject IDs, images, publication and ordering', () => {
  assert.deepEqual(validateAdminMenuPatch({ pricePaise: 1250, available: false }), { pricePaise: 1250, available: false });
  assert.deepEqual(validateAdminMenuPatch({ name: 'Masala dosa', description: 'Crisp', isVeg: true, availabilityNote: 'Evenings', categoryId: 'breakfast' }),
    { name: 'Masala dosa', description: 'Crisp', isVeg: true, availabilityNote: 'Evenings', categoryId: 'breakfast' });
  for (const field of ['imageAssetKey', 'published', 'sortOrder', 'revision', 'id', 'currency']) {
    assert.throws(() => validateAdminMenuPatch({ [field]: 'changed' }));
  }
  assert.throws(() => validateAdminMenuPatch({ pricePaise: 0 }));
  assert.throws(() => validateAdminMenuPatch({ available: 'false' }));
});

test('shop availability patches support delivery independently and reject unrelated fields', () => {
  assert.deepEqual(validateAdminShopPatch({ deliveryEnabled: false }), { deliveryEnabled: false });
  assert.deepEqual(validateAdminShopPatch({ acceptsOrders: false }), { acceptsOrders: false });
  assert.throws(() => validateAdminShopPatch({}));
  assert.throws(() => validateAdminShopPatch({ deliveryEnabled: 'false' }));
  assert.throws(() => validateAdminShopPatch({ private: false }));
  assert.deepEqual(validateAdminShopPatch({ shopLocation: { latitude: 45, longitude: -120 } }), { shopLocation: { latitude: 45, longitude: -120 } });
  assert.deepEqual(validateAdminShopPatch({ shopLocation: null }), { shopLocation: null });
  assert.throws(() => validateAdminShopPatch({ shopLocation: { latitude: 91, longitude: 0 } }));
});

test('customers without active owner membership are denied before shop or order access', async () => {
  const paths = [];
  const db = { doc(path) { paths.push(path); return { async get() { return { exists: false }; } }; } };
  const handler = createAdminHandler(db, async () => { throw new Error('must not be called'); });
  await assert.rejects(handler({ auth: { uid: 'customer-1' }, data: { op: 'bootstrap', shopId: 'demo-shop', period: 'all' } }),
    error => error instanceof HttpsError && error.code === 'permission-denied');
  assert.deepEqual(paths, ['shops/demo-shop/members/customer-1']);
});

test('inactive owner memberships are denied before shop data is read', async () => {
  const paths = [];
  const db = { doc(path) { paths.push(path); return { async get() { return {
    exists: true,
    data: () => ({ role: 'owner', active: false, grantedBy: 'operator-1', grantedAt: { seconds: 1, nanoseconds: 0 } }),
  }; } }; } };
  const handler = createAdminHandler(db, async () => { throw new Error('must not be called'); });
  await assert.rejects(handler({ auth: { uid: 'owner-1' }, data: { op: 'access', shopId: 'demo-shop' } }),
    error => error instanceof HttpsError && error.code === 'permission-denied');
  assert.deepEqual(paths, ['shops/demo-shop/members/owner-1']);
});

test('concurrent accept/reject requests serialize and only the winning decision is recorded', async () => {
  const stamp = { seconds: 1, nanoseconds: 0 };
  const order = { shopId: 'demo-shop', customerUid: 'customer-1', items: [{ menuItemId: 'dish', nameSnapshot: 'Dish', imageAssetKey: 'dish.jpg', unitPricePaise: 100, quantity: 1, lineTotalPaise: 100, menuRevision: 1 }], currency: 'INR', subtotalPaise: 100, discountPaise: 0, deliveryFeePaise: 0, totalPaise: 100, status: 'placed', statusVersion: 1, payment: { status: 'unpaid' }, fulfillment: 'pickup', addressSnapshot: null, createdAt: stamp, updatedAt: stamp };
  const member = { role: 'owner', active: true, grantedBy: 'operator', grantedAt: stamp };
  const history = new Map(); let queue = Promise.resolve();
  const ref = path => ({ path, id: path.split('/').at(-1), async get() { return { exists: path === 'shops/demo-shop/members/owner-1', data: () => member }; }, collection(name) { return ref(`${path}/${name}`); }, doc(id) { return ref(`${path}/${id}`); } });
  const orderRef = ref('orders/order-1');
  const db = {
    doc: ref,
    runTransaction(callback) {
      const run = queue.then(async () => {
        const updates = [], creates = [];
        const tx = {
          async get(target) {
            if (target.path === 'shops/demo-shop/members/owner-1') return { exists: true, data: () => member };
            if (target.path === 'orders/order-1') return { exists: true, id: 'order-1', data: () => order };
            if (target.path.startsWith('orders/order-1/statusHistory/')) {
              const value = history.get(target.path);
              return { exists: Boolean(value), id: target.id, data: () => value };
            }
            throw new Error(`Unexpected transaction read ${target.path}`);
          },
          update(target, patch) { updates.push([target.path, patch]); },
          create(target, value) { creates.push([target.path, value]); },
        };
        const result = await callback(tx);
        for (const [, patch] of updates) Object.assign(order, patch);
        for (const [path, value] of creates) history.set(path, value);
        return result;
      });
      queue = run.catch(() => {});
      return run;
    },
  };
  const handler = createAdminHandler(db, async () => ({}));
  const request = status => handler({ auth: { uid: 'owner-1' }, data: { op: 'status', shopId: 'demo-shop', orderId: 'order-1', expectedVersion: 1, status } });
  const results = await Promise.allSettled([request('accepted'), request('rejected')]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1, JSON.stringify(results.map(result => result.status === 'rejected' ? { code: result.reason.code, message: result.reason.message } : result.value)));
  const rejected = results.find(result => result.status === 'rejected');
  assert.equal(rejected.reason.code, 'aborted');
  assert.ok(['accepted', 'rejected'].includes(order.status));
  assert.equal(order.statusVersion, 2);
  assert.equal(history.size, 1);
  const replay = await request(order.status);
  assert.equal(replay.alreadyApplied, true);
});

test('owner menu creation uses active category data, server IDs, current sort order and bumps the customer menu version', async () => {
  const stamp = { seconds: 1, nanoseconds: 0 };
  const docs = new Map([
    ['shops/demo-shop/members/owner-1', { role: 'owner', active: true, grantedBy: 'operator', grantedAt: stamp }],
    ['shops/demo-shop', { name: 'Desii Bites', contactEmail: 'owner@example.invalid', currency: 'INR', timezone: 'Asia/Kolkata', acceptsOrders: true, deliveryEnabled: true, fulfillmentOptions: ['pickup', 'delivery'], menuVersion: 4, createdAt: stamp, updatedAt: stamp }],
    ['shops/demo-shop/menuCategories/category-1', { name: 'Breakfast', sortOrder: 0, isActive: true, imageAssetKey: 'breakfast.jpg', createdAt: stamp, updatedAt: stamp }],
  ]);
  const ref = path => ({ path, id: path.split('/').at(-1), async get() { const value = docs.get(path); return { exists: value !== undefined, id: this.id, data: () => value, ref: this }; }, collection(name) { return { doc(id) { return ref(`${path}/${name}/${id}`); } }; } });
  const menuPath = 'shops/demo-shop/menuItems';
  const query = { path: `${menuPath}?sortOrder=desc`, orderBy() { return this; }, limit() { return this; } };
  const db = {
    doc: ref,
    collection(path) { return { doc(id) { return ref(`${path}/${id ?? 'generated-menu-id'}`); }, orderBy() { return query; } }; },
    async runTransaction(run) {
      const writes = [], tx = {
        async get(target) {
          if (target === query) return { empty: false, docs: [{ data: () => ({ sortOrder: 6 }) }] };
          const value = docs.get(target.path); return { exists: value !== undefined, id: target.id, data: () => value };
        },
        create(target, value) { writes.push(['create', target.path, value]); },
        update(target, value) { writes.push(['update', target.path, value]); },
      };
      const result = await run(tx);
      for (const [kind, path, value] of writes) docs.set(path, kind === 'update' ? { ...docs.get(path), ...value } : value);
      return result;
    },
  };
  const handler = createAdminHandler(db, async () => ({}));
  const result = await handler({ auth: { uid: 'owner-1' }, data: { op: 'menuCreate', shopId: 'demo-shop', item: {
    name: 'Owner supplied dish', description: 'Owner supplied description', pricePaise: 1250,
    availabilityNote: '', isVeg: true, available: false, categoryId: 'category-1',
  } } });
  assert.equal(result.id, 'generated-menu-id');
  assert.equal(result.data.sortOrder, 7);
  assert.equal(result.data.imageAssetKey, 'breakfast.jpg');
  assert.equal(result.data.published, true);
  assert.equal(result.data.available, false);
  assert.equal(result.data.pricePaise, 1250);
  assert.equal(docs.get('shops/demo-shop').menuVersion, 5);
});

test('owner delivery cancellation records a terminal handoff and clears partner location', async () => {
  const stamp = { seconds: 1, nanoseconds: 0 }, docs = new Map([
    ['shops/demo-shop/members/owner-1', { role: 'owner', active: true, grantedBy: 'operator-1', grantedAt: stamp }],
    ['orders/order-1', { shopId: 'demo-shop', customerUid: 'customer-1', items: [{ menuItemId: 'dish', nameSnapshot: 'Dish', imageAssetKey: 'dish.jpg', unitPricePaise: 100, quantity: 1, lineTotalPaise: 100, menuRevision: 1 }], currency: 'INR', subtotalPaise: 100, discountPaise: 0, deliveryFeePaise: 3500, totalPaise: 3600, status: 'food_ready', statusVersion: 1, payment: { status: 'unpaid' }, fulfillment: 'delivery', addressSnapshot: { label: 'Home', addressLine: 'Street 1', area: 'Area', city: 'City', pincode: '560001', deliveryInstructions: '' }, delivery: { partnerUid: 'driver-1', status: 'picked_up', statusVersion: 2 }, createdAt: stamp, updatedAt: stamp }],
    ['shops/demo-shop/locationShares/delivery-order-1', { active: true, ownerUid: 'driver-1', latitude: 10, longitude: 20, accuracyM: 5 }],
  ]);
  const ref = path => ({ path, id: path.split('/').at(-1), async get() { const value = docs.get(path); return { exists: value !== undefined, id: path.split('/').at(-1), data: () => value, ref: this }; }, collection(name) { return { doc(id) { return ref(`${path}/${name}/${id}`); } }; } });
  const db = { doc: ref, async runTransaction(run) {
    const changes = [], tx = { async get(target) { const value = docs.get(target.path); return { exists: value !== undefined, id: target.id, data: () => value }; },
      update(target, patch) { changes.push([target.path, { ...docs.get(target.path), ...patch }]); }, create(target, value) { changes.push([target.path, value]); } };
    const result = await run(tx); for (const [path, value] of changes) docs.set(path, value); return result;
  } };
  const handler = createAdminHandler(db, async () => ({}));
  const request = { auth: { uid: 'owner-1' }, data: { op: 'deliveryCancel', shopId: 'demo-shop', orderId: 'order-1', expectedVersion: 2 } };
  const result = await handler(request);
  assert.equal(result.order.data.delivery.status, 'cancelled');
  const share = docs.get('shops/demo-shop/locationShares/delivery-order-1'); assert.equal(share.active, false); assert.equal(share.latitude, null);
  assert.equal((await handler(request)).alreadyApplied, true);
});

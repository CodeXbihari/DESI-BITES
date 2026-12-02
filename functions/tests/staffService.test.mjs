import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpsError } from 'firebase-functions/v2/https';
import { createStaffHandler, validateDeliveryTransition } from '../src/staffService.ts';

test('delivery status progression permits only each next handoff', () => {
  assert.equal(validateDeliveryTransition('assigned', 'accepted'), 'accepted');
  assert.equal(validateDeliveryTransition('accepted', 'picked_up'), 'picked_up');
  assert.equal(validateDeliveryTransition('picked_up', 'out_for_delivery'), 'out_for_delivery');
  assert.equal(validateDeliveryTransition('out_for_delivery', 'delivered'), 'delivered');
  for (const [from, to] of [['assigned', 'picked_up'], ['accepted', 'delivered'], ['delivered', 'assigned']]) {
    assert.throws(() => validateDeliveryTransition(from, to), error => error instanceof HttpsError && error.code === 'failed-precondition');
  }
});

test('staff callable rejects missing authentication before any database read', async () => {
  const db = { doc() { throw new Error('Database must not be read.'); } };
  const handler = createStaffHandler(db, async () => ({}), () => ({ seconds: 1, nanoseconds: 0 }));
  await assert.rejects(handler({ data: { op: 'access', shopId: 'shop-a' } }), error => error.code === 'unauthenticated');
});

test('customer and inactive memberships cannot access the delivery callable', async () => {
  for (const membership of [null, { role: 'owner', active: true, grantedBy: 'operator', grantedAt: { seconds: 1, nanoseconds: 0 } },
    { role: 'delivery', active: false, grantedBy: 'operator', grantedAt: { seconds: 1, nanoseconds: 0 }, displayName: 'Delivery One', phoneNumber: '+15550000001' }]) {
    const db = { doc() { return { async get() { return { exists: Boolean(membership), data: () => membership }; } }; } };
    const handler = createStaffHandler(db, async () => ({}), () => ({ seconds: 1, nanoseconds: 0 }));
    await assert.rejects(handler({ auth: { uid: 'user-a' }, data: { op: 'access', shopId: 'shop-a' } }), error => error.code === 'permission-denied');
  }
});

test('revoking a delivery partner immediately clears their active location shares', async () => {
  const stamp = { seconds: 100, nanoseconds: 0 };
  const docs = new Map([
    ['shops/shop-a/members/owner-1', { role: 'owner', active: true, grantedBy: 'operator', grantedAt: stamp }],
    ['shops/shop-a/members/driver-1', { role: 'delivery', active: true, grantedBy: 'operator', grantedAt: stamp, displayName: 'Driver', phoneNumber: '+15550000001' }],
    ['shops/shop-a/locationShares/delivery-order-1', { kind: 'delivery', ownerUid: 'driver-1', active: true, latitude: 10, longitude: 20, accuracyM: 5 }],
  ]);
  const ref = path => ({ path, id: path.split('/').at(-1), async get() { const value = docs.get(path); return { exists: value !== undefined, data: () => value }; } });
  const db = {
    doc: ref,
    async runTransaction(run) {
      const changes = [], tx = {
        async get(target) { const value = docs.get(target.path); return { exists: value !== undefined, data: () => value }; },
        update(target, patch) { changes.push([target.path, patch]); }, delete(target) { changes.push([target.path, null]); },
        set(target, value) { changes.push([target.path, value]); }, create(target, value) { changes.push([target.path, value]); },
      };
      const result = await run(tx);
      for (const [path, patch] of changes) { if (patch === null) docs.delete(path); else docs.set(path, { ...docs.get(path), ...patch }); }
      return result;
    },
    collection(path) {
      const filters = [];
      const query = { where(field, operator, value) { filters.push([field, operator, value]); return query; }, limit() { return query; }, async get() {
        const rows = [...docs].filter(([key, value]) => key.startsWith(`${path}/`) && filters.every(([field, operator, expected]) => operator === '==' && value[field] === expected));
        return { empty: rows.length === 0, docs: rows.map(([key, value]) => ({ id: key.split('/').at(-1), ref: ref(key), data: () => value })) };
      } };
      return query;
    },
    batch() {
      const changes = [];
      return { update(target, patch) { changes.push([target.path, patch]); }, async commit() { for (const [path, patch] of changes) docs.set(path, { ...docs.get(path), ...patch }); } };
    },
  };
  const handler = createStaffHandler(db, async () => ({}), () => stamp);
  await handler({ auth: { uid: 'owner-1' }, data: { op: 'staffActive', shopId: 'shop-a', staffUid: 'driver-1', active: false } });
  assert.equal(docs.get('shops/shop-a/members/driver-1').active, false);
  const share = docs.get('shops/shop-a/locationShares/delivery-order-1');
  assert.equal(share.active, false); assert.equal(share.latitude, null); assert.equal(share.longitude, null);
});

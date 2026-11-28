import test from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import { createLocationHandler, LOCATION_SESSION_TTL_MS, validateLocationPoint, validatePickupEstimate } from '../src/locationService.ts';

const now = Timestamp.fromMillis(1_800_000_000_000);
const stamp = Timestamp.fromMillis(1_700_000_000_000);
const ownerMember = { role: 'owner', active: true, grantedBy: 'operator', grantedAt: stamp };
const driverMember = { role: 'delivery', active: true, grantedBy: 'operator', grantedAt: stamp, displayName: 'Partner', phoneNumber: '+15550000001' };
const order = (kind, status = 'placed') => ({ shopId: 'demo-shop', customerUid: 'customer-1', items: [{ menuItemId: 'dish', nameSnapshot: 'Dish', imageAssetKey: 'dish.jpg', unitPricePaise: 1000, quantity: 1, lineTotalPaise: 1000, menuRevision: 1 }], currency: 'INR', subtotalPaise: 1000, discountPaise: 0, deliveryFeePaise: kind === 'delivery' ? 3500 : 0, totalPaise: kind === 'delivery' ? 4500 : 1000, status, statusVersion: 1, payment: { status: 'unpaid' }, fulfillment: kind, addressSnapshot: kind === 'delivery' ? { label: 'Home', addressLine: 'Street 1', area: 'Area', city: 'City', pincode: '560001', deliveryInstructions: '' } : null, ...(kind === 'delivery' ? { delivery: { partnerUid: 'driver-1', status: 'picked_up', statusVersion: 2 } } : {}), createdAt: stamp, updatedAt: stamp });
function harness(seed = {}) {
  const docs = new Map(Object.entries(seed));
  let currentTime = now;
  const ref = path => ({ path, async get() { const value = docs.get(path); return { exists: value !== undefined, data: () => value }; } });
  const db = {
    doc: ref,
    async runTransaction(run) {
      const changes = [];
      const tx = {
        async get(target) { const value = docs.get(target.path); return { exists: value !== undefined, data: () => value }; },
        set(target, value) { changes.push([target.path, value]); },
        update(target, patch) { changes.push([target.path, { ...docs.get(target.path), ...patch }]); },
      };
      const result = await run(tx);
      for (const [path, value] of changes) docs.set(path, value);
      return result;
    },
    collection(path) {
      const query = filters => ({
        where(field, operator, value) { return query([...filters, [field, operator, value]]); },
        limit() { return this; },
        async get() {
          const matches = [...docs].filter(([key, data]) => key.startsWith(`${path}/`) && filters.every(([field, operator, value]) => {
            const actual = field.split('.').reduce((item, part) => item?.[part], data);
            return operator === '==' ? actual === value : operator === 'in' && value.includes(actual);
          }));
          return { docs: matches.map(([key, data]) => ({ id: key.split('/').at(-1), ref: ref(key), data: () => data })), empty: matches.length === 0 };
        },
      });
      return query([]);
    },
  };
  return { db, docs, handler: createLocationHandler(db, () => currentTime), setNow(value) { currentTime = value; } };
}
const start = (kind, uid, extra = {}) => ({ auth: { uid }, data: { op: 'start', shopId: 'demo-shop', orderId: 'order-1', kind, consent: true, ...(kind === 'pickup' ? { estimatedPickupAt: { seconds: now.seconds + 300, nanoseconds: 0 } } : {}), ...extra } });

test('location coordinates and pickup estimates are bounded and validated', () => {
  assert.deepEqual(validateLocationPoint({ latitude: 45, longitude: -120, accuracyM: 10 }), { latitude: 45, longitude: -120, accuracyM: 10 });
  for (const point of [{ latitude: 91, longitude: 0, accuracyM: 1 }, { latitude: 0, longitude: 181, accuracyM: 1 }, { latitude: 0, longitude: 0, accuracyM: 5001 }, { latitude: NaN, longitude: 0, accuracyM: 1 }]) assert.throws(() => validateLocationPoint(point));
  assert.equal(validatePickupEstimate({ seconds: now.seconds + 300, nanoseconds: 0 }, now).seconds, now.seconds + 300);
  assert.throws(() => validatePickupEstimate({ seconds: now.seconds + 90_000, nanoseconds: 0 }, now));
});

test('pickup location requires explicit customer consent and is private to that customer and owner', async () => {
  const h = harness({ 'orders/order-1': order('pickup'), 'shops/demo-shop/members/owner-1': ownerMember });
  await assert.rejects(h.handler({ ...start('pickup', 'customer-1'), data: { ...start('pickup', 'customer-1').data, consent: false } }), e => e.code === 'failed-precondition');
  await assert.rejects(h.handler(start('pickup', 'customer-2')), e => e.code === 'permission-denied');
  await h.handler(start('pickup', 'customer-1'));
  await h.handler({ auth: { uid: 'customer-1' }, data: { op: 'update', shopId: 'demo-shop', orderId: 'order-1', kind: 'pickup', point: { latitude: 10, longitude: 20, accuracyM: 12 } } });
  await assert.rejects(h.handler({ auth: { uid: 'customer-2' }, data: { op: 'stop', shopId: 'demo-shop', orderId: 'order-1', kind: 'pickup' } }), e => e.code === 'permission-denied');
  const listed = await h.handler({ auth: { uid: 'owner-1' }, data: { op: 'list', shopId: 'demo-shop', kind: 'pickup' } });
  assert.equal(listed.shares[0].location.latitude, 10);
  assert.equal(listed.shares[0].estimatedPickupAt.seconds, now.seconds + 300);
  await h.handler({ auth: { uid: 'customer-1' }, data: { op: 'stop', shopId: 'demo-shop', orderId: 'order-1', kind: 'pickup' } });
  assert.equal(h.docs.get('shops/demo-shop/locationShares/pickup-order-1').latitude, null);
});

test('delivery partner sharing starts only after pickup on an active assignment and expires', async () => {
  const h = harness({ 'orders/order-1': order('delivery'), 'shops/demo-shop': { name: 'Shop', contactEmail: 'x@y.invalid', currency: 'INR', timezone: 'Asia/Kolkata', acceptsOrders: true, deliveryEnabled: true, fulfillmentOptions: ['pickup', 'delivery'], menuVersion: 1, createdAt: stamp, updatedAt: stamp, shopLocation: { latitude: 15, longitude: 75 } }, 'shops/demo-shop/members/driver-1': driverMember });
  await assert.rejects(h.handler(start('delivery', 'other-driver')), e => e.code === 'permission-denied');
  await h.handler(start('delivery', 'driver-1'));
  const share = h.docs.get('shops/demo-shop/locationShares/delivery-order-1');
  assert.equal(share.active, true);
  assert.equal(share.expiresAt.toMillis(), now.toMillis() + LOCATION_SESSION_TTL_MS);
  await h.handler({ auth: { uid: 'driver-1' }, data: { op: 'update', shopId: 'demo-shop', orderId: 'order-1', kind: 'delivery', point: { latitude: 10, longitude: 20, accuracyM: 12 } } });
  await assert.rejects(h.handler({ auth: { uid: 'customer-2' }, data: { op: 'delivery', shopId: 'demo-shop', orderId: 'order-1' } }), e => e.code === 'not-found');
  const customerView = await h.handler({ auth: { uid: 'customer-1' }, data: { op: 'delivery', shopId: 'demo-shop', orderId: 'order-1' } });
  assert.equal(customerView.location.longitude, 20);
  assert.deepEqual(customerView.shopLocation, { latitude: 15, longitude: 75 });
});

test('expired pickup sessions are hidden from administrators and have stored coordinates cleared', async () => {
  const h = harness({
    'orders/order-1': order('pickup'),
    'shops/demo-shop/members/owner-1': ownerMember,
    'shops/demo-shop/locationShares/pickup-order-1': { shopId: 'demo-shop', orderId: 'order-1', kind: 'pickup', ownerUid: 'customer-1', active: true,
      latitude: 10, longitude: 20, accuracyM: 8, estimatedPickupAt: Timestamp.fromMillis(now.toMillis() + 300_000),
      updatedAt: now, expiresAt: Timestamp.fromMillis(now.toMillis() - 1) },
  });
  const result = await h.handler({ auth: { uid: 'owner-1' }, data: { op: 'list', shopId: 'demo-shop', kind: 'pickup' } });
  assert.equal(result.shares.length, 1);
  assert.equal(result.shares[0].location, null);
  assert.equal(result.shares[0].active, false);
  const stored = h.docs.get('shops/demo-shop/locationShares/pickup-order-1');
  assert.equal(stored.active, false);
  assert.equal(stored.latitude, null);
  assert.equal(stored.longitude, null);
});

test('expired sessions reject further writes, collection completion blocks new pickup sessions, and inactive partners cannot start', async () => {
  const h = harness({ 'orders/order-1': order('pickup'), 'shops/demo-shop/members/owner-1': ownerMember });
  await h.handler(start('pickup', 'customer-1'));
  h.setNow(Timestamp.fromMillis(now.toMillis() + LOCATION_SESSION_TTL_MS + 1));
  await assert.rejects(h.handler({ auth: { uid: 'customer-1' }, data: { op: 'update', shopId: 'demo-shop', orderId: 'order-1', kind: 'pickup', point: { latitude: 10, longitude: 20, accuracyM: 5 } } }), e => e.code === 'permission-denied');
  const collected = harness({ 'orders/order-1': { ...order('pickup'), pickupStatus: 'collected' } });
  await assert.rejects(collected.handler(start('pickup', 'customer-1')), e => e.code === 'failed-precondition');
  const pastEstimate = harness({ 'orders/order-1': { ...order('pickup'), estimatedPickupAt: Timestamp.fromMillis(now.toMillis() - 60 * 60_000), pickupStatus: 'awaiting_collection' } });
  await pastEstimate.handler({ auth: { uid: 'customer-1' }, data: { op: 'start', shopId: 'demo-shop', orderId: 'order-1', kind: 'pickup', consent: true } });
  assert.equal(pastEstimate.docs.get('shops/demo-shop/locationShares/pickup-order-1').active, true);
  const revoked = harness({ 'orders/order-1': order('delivery'), 'shops/demo-shop/members/driver-1': { ...driverMember, active: false } });
  await assert.rejects(revoked.handler(start('delivery', 'driver-1')), e => e.code === 'permission-denied');
});

test('admin list requires active owner membership and closed delivery assignments reveal no location', async () => {
  const revoked = harness({ 'shops/demo-shop/members/staff-1': driverMember });
  await assert.rejects(revoked.handler({ auth: { uid: 'staff-1' }, data: { op: 'list', shopId: 'demo-shop', kind: 'delivery' } }), e => e.code === 'permission-denied');
  const closedOrder = { ...order('delivery'), delivery: { partnerUid: 'driver-1', status: 'cancelled', statusVersion: 3 } };
  const shop = { name: 'Shop', contactEmail: 'x@y.invalid', currency: 'INR', timezone: 'Asia/Kolkata', acceptsOrders: true, deliveryEnabled: true, fulfillmentOptions: ['pickup', 'delivery'], menuVersion: 1, createdAt: stamp, updatedAt: stamp };
  const closed = harness({ 'orders/order-1': closedOrder, 'shops/demo-shop': shop, 'shops/demo-shop/members/driver-1': driverMember,
    'shops/demo-shop/locationShares/delivery-order-1': { ownerUid: 'driver-1', active: true, latitude: 10, longitude: 20, accuracyM: 5, expiresAt: Timestamp.fromMillis(now.toMillis() + 60_000), updatedAt: now } });
  const result = await closed.handler({ auth: { uid: 'customer-1' }, data: { op: 'delivery', shopId: 'demo-shop', orderId: 'order-1' } });
  assert.equal(result.location, null);
});

test('stale readings are explicitly marked and revocation or reassignment blocks continued sharing', async () => {
  const shop = { name: 'Shop', contactEmail: 'x@y.invalid', currency: 'INR', timezone: 'Asia/Kolkata', acceptsOrders: true, deliveryEnabled: true, fulfillmentOptions: ['pickup', 'delivery'], menuVersion: 1, createdAt: stamp, updatedAt: stamp };
  const h = harness({ 'orders/order-1': order('delivery'), 'shops/demo-shop': shop, 'shops/demo-shop/members/driver-1': driverMember });
  await h.handler(start('delivery', 'driver-1'));
  await h.handler({ auth: { uid: 'driver-1' }, data: { op: 'update', shopId: 'demo-shop', orderId: 'order-1', kind: 'delivery', point: { latitude: 10, longitude: 20, accuracyM: 8 } } });
  h.setNow(Timestamp.fromMillis(now.toMillis() + 46_000));
  const customerView = await h.handler({ auth: { uid: 'customer-1' }, data: { op: 'delivery', shopId: 'demo-shop', orderId: 'order-1' } });
  assert.equal(customerView.location.stale, true);
  h.docs.set('shops/demo-shop/members/driver-1', { ...driverMember, active: false });
  await assert.rejects(h.handler({ auth: { uid: 'driver-1' }, data: { op: 'update', shopId: 'demo-shop', orderId: 'order-1', kind: 'delivery', point: { latitude: 10, longitude: 20, accuracyM: 8 } } }), e => e.code === 'permission-denied');
  h.docs.set('shops/demo-shop/members/driver-1', driverMember);
  h.docs.set('orders/order-1', { ...order('delivery'), delivery: { partnerUid: 'new-driver', status: 'picked_up', statusVersion: 4 } });
  await assert.rejects(h.handler({ auth: { uid: 'driver-1' }, data: { op: 'update', shopId: 'demo-shop', orderId: 'order-1', kind: 'delivery', point: { latitude: 10, longitude: 20, accuracyM: 8 } } }), e => e.code === 'permission-denied');
  const afterReassignment = await h.handler({ auth: { uid: 'customer-1' }, data: { op: 'delivery', shopId: 'demo-shop', orderId: 'order-1' } });
  assert.equal(afterReassignment.location, null);
});

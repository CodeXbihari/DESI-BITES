import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpsError } from 'firebase-functions/v2/https';
import { createNotificationDispatcher, createNotificationHandler, deriveOrderNotificationEvents, notificationCopy, notificationTokenId } from '../src/notificationService.ts';

function fakeDb(seed = {}) {
  const docs = new Map(Object.entries(seed));
  let transactionQueue = Promise.resolve();
  const ref = path => ({ path, id: path.split('/').at(-1), async get() { const value = docs.get(path); return { exists: docs.has(path), data: () => value }; }, async set(value, options) { docs.set(path, options?.merge ? { ...docs.get(path), ...value } : value); } });
  return {
    docs, doc: ref,
    async runTransaction(fn) {
      const previous = transactionQueue; let release;
      transactionQueue = new Promise(resolve => { release = resolve; });
      await previous;
      try {
        const writes = [];
        const tx = { async get(target) { const value = docs.get(target.path); return { exists: docs.has(target.path), data: () => value }; }, set(target, value, options) { writes.push(() => docs.set(target.path, options?.merge ? { ...docs.get(target.path), ...value } : value)); }, create(target, value) { writes.push(() => { if (docs.has(target.path)) throw new Error('exists'); docs.set(target.path, value); }); }, delete(target) { writes.push(() => docs.delete(target.path)); } };
        const result = await fn(tx); writes.forEach(write => write()); return result;
      } finally { release(); }
    },
    collection(path) { return { where(field, op, value) { this.filter = [field, value]; return this; }, limit() { return this; }, async get() { const [field, value] = this.filter ?? []; const prefix = `${path}/`; const docsOut = [...docs].filter(([key, item]) => key.startsWith(prefix) && item[field] === value).map(([key, item]) => ({ id: key.slice(prefix.length), ref: ref(key), data: () => item })); return { docs: docsOut }; } }; },
  };
}

test('notification management requires authentication and strict operations', async () => {
  const db = fakeDb(); const handler = createNotificationHandler(db, () => 'now');
  await assert.rejects(handler({ data: { op: 'register', token: 'x'.repeat(24), platform: 'ios' } }), e => e.code === 'unauthenticated');
  await assert.rejects(handler({ auth: { uid: 'u1' }, data: { op: 'clientEvent', type: 'order_completed' } }), e => e.code === 'invalid-argument');
  await assert.rejects(handler({ auth: { uid: 'u1' }, data: { op: 'register', token: 'x'.repeat(24), platform: 'android', uid: 'victim' } }), e => e.code === 'invalid-argument');
});

test('registration hashes tokens, binds ownership to auth, rejects another account and unregisters only the caller', async () => {
  const db = fakeDb(); const handler = createNotificationHandler(db, () => 'time'); const token = 'fcm-device-token-123456789012345';
  await handler({ auth: { uid: 'u1' }, data: { op: 'register', token, platform: 'ios' } });
  const id = notificationTokenId(token); assert.notEqual(id, token); assert.equal(db.docs.get(`notificationTokens/${id}`).uid, 'u1');
  await assert.rejects(handler({ auth: { uid: 'u2' }, data: { op: 'register', token, platform: 'android' } }), e => e.code === 'permission-denied');
  assert.equal(db.docs.get(`notificationTokens/${id}`).uid, 'u1');
  await handler({ auth: { uid: 'u1' }, data: { op: 'unregister', token } }); assert.equal(db.docs.has(`notificationTokens/${id}`), false);
  await handler({ auth: { uid: 'u2' }, data: { op: 'register', token, platform: 'android' } });
  await handler({ auth: { uid: 'u2' }, data: { op: 'unregister', token } }); assert.equal(db.docs.has(`notificationTokens/${id}`), false);
});

test('device registration limits include cooldown, window expiry and safe resource-exhausted responses', async () => {
  const db = fakeDb(); let now = 1_000;
  const handler = createNotificationHandler(db, () => new Date(now), { nowMs: () => now,
    rateLimits: { register: { limit: 2, windowMs: 10_000, cooldownMs: 3_000 } } });
  const call = token => handler({ auth: { uid: 'driver1' }, data: { op: 'register', token, platform: 'android' } });
  await call('device-token-registration-000001');
  await call('device-token-registration-000001'); // Stable-token login retry is idempotent.
  await assert.rejects(call('device-token-registration-000002'), e => e.code === 'resource-exhausted' && /wait/i.test(e.message));
  now += 3_000; await call('device-token-registration-000002');
  now += 3_000;
  await assert.rejects(call('device-token-registration-000003'), e => e.code === 'resource-exhausted' && /too many/i.test(e.message));
  now = 11_000; await call('device-token-registration-000003');
});

test('preference changes are rate-limited while unchanged retries are idempotent', async () => {
  const db = fakeDb(); let now = 50_000;
  const handler = createNotificationHandler(db, () => new Date(now), { nowMs: () => now,
    rateLimits: { preferences: { limit: 2, windowMs: 60_000, cooldownMs: 1_000 } } });
  const change = preferences => handler({ auth: { uid: 'customer1' }, data: { op: 'preferences', preferences } });
  await change({ customerOrderUpdates: true, staffDeliveryAssignments: false });
  await change({ customerOrderUpdates: true, staffDeliveryAssignments: false });
  await assert.rejects(change({ customerOrderUpdates: false, staffDeliveryAssignments: false }), e => e.code === 'resource-exhausted');
  now += 1_000;
  await change({ customerOrderUpdates: false, staffDeliveryAssignments: false });
  now += 1_000;
  await assert.rejects(change({ customerOrderUpdates: true, staffDeliveryAssignments: true }), e => e.code === 'resource-exhausted');
  now = 111_000;
  await change({ customerOrderUpdates: true, staffDeliveryAssignments: true });
});

test('concurrent registrations cannot exceed the per-user transaction limit', async () => {
  const db = fakeDb();
  const handler = createNotificationHandler(db, () => new Date(), { nowMs: () => 100_000,
    rateLimits: { register: { limit: 1, windowMs: 60_000, cooldownMs: 0 } } });
  const outcomes = await Promise.allSettled(['device-token-concurrent-00001', 'device-token-concurrent-00002'].map(token =>
    handler({ auth: { uid: 'customer2' }, data: { op: 'register', token, platform: 'ios' } })));
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
  const denied = outcomes.find(result => result.status === 'rejected');
  assert.equal(denied.reason.code, 'resource-exhausted');
});

test('preferences default off and reject unknown preference keys', async () => {
  const db = fakeDb(), handler = createNotificationHandler(db, () => 'time');
  assert.deepEqual((await handler({ auth: { uid: 'u1' }, data: { op: 'getPreferences' } })).preferences, { customerOrderUpdates: false, staffDeliveryAssignments: false });
  await assert.rejects(handler({ auth: { uid: 'u1' }, data: { op: 'preferences', preferences: { customerOrderUpdates: true, staffDeliveryAssignments: false, marketing: true } } }), e => e.code === 'invalid-argument');
  await handler({ auth: { uid: 'u1' }, data: { op: 'preferences', preferences: { customerOrderUpdates: true, staffDeliveryAssignments: false } } });
  assert.deepEqual((await handler({ auth: { uid: 'u1' }, data: { op: 'getPreferences' } })).preferences, { customerOrderUpdates: true, staffDeliveryAssignments: false });
});

test('trusted order changes derive deterministic minimal customer and staff events', () => {
  const before = { status: 'placed', statusVersion: 1, shopId: 'shop', customerUid: 'customer', fulfillment: 'delivery', addressSnapshot: { phone: 'private', line: 'private' }, delivery: null };
  const accepted = { ...before, status: 'accepted', statusVersion: 2 };
  const events = deriveOrderNotificationEvents('order_1', before, accepted);
  assert.equal(events.length, 1); assert.equal(events[0].type, 'order_accepted'); assert.equal(events[0].recipientUid, 'customer');
  assert.equal(JSON.stringify(events).includes('private'), false);
  assert.equal(deriveOrderNotificationEvents('order_1', before, accepted)[0].id, events[0].id);
  const assigned = deriveOrderNotificationEvents('order_1', accepted, { ...accepted, delivery: { partnerUid: 'driver', status: 'assigned', statusVersion: 1 } });
  assert.deepEqual(assigned.map(item => `${item.audience}:${item.type}`).sort(), ['customer:delivery_assigned', 'staff:delivery_assigned']);
  assert.equal(deriveOrderNotificationEvents('order_1', before, { ...accepted, fulfillment: 'pickup', delivery: { partnerUid: 'driver', status: 'assigned', statusVersion: 1 } }).some(item => item.audience === 'staff'), false);
});

test('trusted event mapping covers kitchen, pickup, delivery completion/cancellation and assignment replacement', () => {
  const base = { shopId: 'shop', customerUid: 'customer', fulfillment: 'pickup' };
  const customerType = (before, after) => deriveOrderNotificationEvents('o', before, after).find(event => event.audience === 'customer')?.type;
  assert.equal(customerType({ ...base, status: 'accepted', statusVersion: 2 }, { ...base, status: 'preparing', statusVersion: 3 }), 'order_preparing');
  assert.equal(customerType({ ...base, status: 'preparing', statusVersion: 3 }, { ...base, status: 'packed', statusVersion: 4 }), 'order_progress');
  assert.equal(customerType({ ...base, status: 'packed', statusVersion: 4 }, { ...base, status: 'food_ready', statusVersion: 5 }), 'ready_for_pickup');
  assert.equal(customerType({ ...base, status: 'food_ready', statusVersion: 5 }, { ...base, status: 'completed', statusVersion: 6 }), 'order_completed');
  assert.equal(customerType({ ...base, status: 'placed', statusVersion: 1 }, { ...base, status: 'rejected', statusVersion: 2 }), 'order_rejected');
  assert.equal(customerType({ ...base, status: 'placed', statusVersion: 1 }, { ...base, status: 'cancelled', statusVersion: 2 }), 'order_cancelled');
  const deliveryBefore = { ...base, fulfillment: 'delivery', status: 'food_ready', statusVersion: 3, delivery: { partnerUid: 'old-driver', status: 'assigned', statusVersion: 1 } };
  const reassigned = { ...deliveryBefore, delivery: { partnerUid: 'new-driver', status: 'assigned', statusVersion: 2 } };
  assert.deepEqual(deriveOrderNotificationEvents('o', deliveryBefore, reassigned).map(event => `${event.recipientUid}:${event.type}`).sort(), ['customer:delivery_assigned', 'new-driver:delivery_assigned', 'old-driver:assignment_changed'].sort());
  const delivered = { ...deliveryBefore, status: 'completed', statusVersion: 4, delivery: { ...deliveryBefore.delivery, status: 'delivered', statusVersion: 4 } };
  assert.equal(deriveOrderNotificationEvents('o', deliveryBefore, delivered).filter(event => event.audience === 'customer').length, 1);
  const cancelled = { ...deliveryBefore, status: 'cancelled', statusVersion: 4, delivery: { ...deliveryBefore.delivery, status: 'cancelled', statusVersion: 2 } };
  assert.deepEqual(deriveOrderNotificationEvents('o', deliveryBefore, cancelled).map(event => `${event.audience}:${event.type}`).sort(), ['customer:order_cancelled', 'staff:assignment_changed']);
});

test('dispatcher validates customer ownership, delivery fulfillment, active staff and preferences before sending', async () => {
  const order = { shopId: 'shop', customerUid: 'customer', fulfillment: 'delivery', delivery: { partnerUid: 'driver', status: 'assigned' } };
  const seed = {
    'orders/o1': order,
    'shops/shop/members/driver': { role: 'delivery', active: true },
    'users/customer/notificationPreferences/current': { preferences: { customerOrderUpdates: true, staffDeliveryAssignments: false } },
    'users/driver/notificationPreferences/current': { preferences: { customerOrderUpdates: false, staffDeliveryAssignments: true } },
    'notificationTokens/t1': { uid: 'customer', token: 'token-customer' },
    'notificationTokens/t2': { uid: 'driver', token: 'token-driver' },
  };
  const db = fakeDb(seed), sent = [], send = async item => { sent.push(item); };
  const dispatch = createNotificationDispatcher(db, { send }, { now: () => 10 });
  const customerEvent = { id: 'e1', audience: 'customer', recipientUid: 'customer', type: 'order_accepted', orderId: 'o1', shopId: 'shop' };
  assert.deepEqual(await dispatch({ ...customerEvent, recipientUid: 'other' }), { status: 'unauthorized', sent: 0 });
  assert.equal((await dispatch(customerEvent)).sent, 1);
  assert.deepEqual(Object.keys(sent[0].data).sort(), ['audience', 'eventId', 'eventType', 'orderId']);
  assert.equal(sent[0].data.audience, 'customer');
  assert.equal(JSON.stringify(sent[0]).includes('address'), false);
  assert.equal((await dispatch(customerEvent)).sent, 0); // deterministic receipt deduplicates retry
  assert.equal((await dispatch({ id: 'e3', audience: 'staff', recipientUid: 'driver', type: 'delivery_assigned', orderId: 'o1', shopId: 'shop' })).sent, 1);
  db.docs.set('orders/o1', { ...order, delivery: { partnerUid: 'replacement', status: 'assigned' } });
  db.docs.set('shops/shop/members/replacement', { role: 'delivery', active: true });
  assert.equal((await dispatch({ id: 'e4', audience: 'staff', recipientUid: 'driver', type: 'assignment_changed', orderId: 'o1', shopId: 'shop' })).sent, 1);
  db.docs.set('shops/shop/members/driver', { role: 'delivery', active: false });
  assert.equal((await dispatch({ id: 'e5', audience: 'staff', recipientUid: 'driver', type: 'assignment_changed', orderId: 'o1', shopId: 'shop' })).status, 'unauthorized');
  db.docs.set('orders/o1', { ...order, fulfillment: 'pickup' });
  assert.equal((await dispatch({ id: 'e6', audience: 'staff', recipientUid: 'driver', type: 'delivery_assigned', orderId: 'o1', shopId: 'shop' })).status, 'unauthorized');
  assert.equal((await dispatch({ ...customerEvent, id: 'e7', shopId: 'other' })).status, 'stale');
  assert.equal(notificationCopy.order_accepted.body.includes('address'), false);
});

test('emulator dispatch never calls FCM and invalid tokens are removed safely', async () => {
  const db = fakeDb({ 'orders/o1': { shopId: 'shop', customerUid: 'customer' }, 'users/customer/notificationPreferences/current': { preferences: { customerOrderUpdates: true, staffDeliveryAssignments: false } }, 'notificationTokens/t1': { uid: 'customer', token: 'bad' } });
  let calls = 0; const event = { id: 'e1', audience: 'customer', recipientUid: 'customer', type: 'order_accepted', orderId: 'o1', shopId: 'shop' };
  assert.equal((await createNotificationDispatcher(db, { send: async () => { calls++; } }, { emulator: true })(event)).status, 'suppressed'); assert.equal(calls, 0);
  const dispatcher = createNotificationDispatcher(db, { send: async () => { const error = new Error('invalid'); error.code = 'messaging/registration-token-not-registered'; throw error; } }, { now: () => 100 });
  assert.equal((await dispatcher(event)).sent, 0); assert.equal(db.docs.has('notificationTokens/t1'), false); assert.equal(db.docs.get('notificationOutbox/e1/deliveries/t1').status, 'invalid-token');
  const transient = createNotificationDispatcher(db, { send: async () => { const error = new Error('temporary'); error.code = 'messaging/internal-error'; throw error; } }, { now: () => 200 });
  // The invalid token was removed, so only assert transient errors on a fresh token.
  db.docs.set('notificationTokens/t2', { uid: 'customer', token: 'good' });
  await assert.rejects(transient({ ...event, id: 'e2' }), /temporary/);
});

test('transient FCM failures are retryable while successful retries remain deduplicated', async () => {
  const db = fakeDb({
    'orders/o1': { shopId: 'shop', customerUid: 'customer' },
    'users/customer/notificationPreferences/current': { preferences: { customerOrderUpdates: true, staffDeliveryAssignments: false } },
    'notificationTokens/device': { uid: 'customer', token: 'retryable-token' },
  });
  const event = { id: 'retry-event', audience: 'customer', recipientUid: 'customer', type: 'order_accepted', orderId: 'o1', shopId: 'shop' };
  let attempts = 0;
  const dispatch = createNotificationDispatcher(db, { send: async () => {
    attempts += 1;
    if (attempts === 1) { const error = new Error('temporary network failure'); error.code = 'messaging/server-unavailable'; throw error; }
  } }, { now: () => 10_000 });
  await assert.rejects(dispatch(event), /temporary network failure/);
  assert.equal(db.docs.get('notificationOutbox/retry-event/deliveries/device').status, 'failed');
  assert.deepEqual(await dispatch(event), { status: 'sent', sent: 1 });
  assert.deepEqual(await dispatch(event), { status: 'sent', sent: 0 });
  assert.equal(attempts, 2);
});

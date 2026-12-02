import { before, after, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { environment, functionsPort, seed, webClient } from '../../../tests/emulator/helpers.mjs';
import { address, membership, order, time } from '../../../tests/emulator/fixtures.mjs';

let env, owner, staff, outsider, replacement;
before(async () => { env = await environment(); });
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await seed(env);
  owner = await webClient(); staff = await webClient(); outsider = await webClient(); replacement = await webClient();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const deliveryMember = { role: 'delivery', active: true, grantedBy: owner.auth.currentUser.uid, grantedAt: time, displayName: 'Test Partner', phoneNumber: '+15550000002' };
    await setDoc(doc(db, `shops/shop-a/members/${owner.auth.currentUser.uid}`), membership);
    await setDoc(doc(db, `shops/shop-a/members/${staff.auth.currentUser.uid}`), deliveryMember);
    await setDoc(doc(db, `shops/shop-a/members/${replacement.auth.currentUser.uid}`), { ...deliveryMember, displayName: 'Replacement Partner' });
    await setDoc(doc(db, 'orders/ready-delivery'), { shopId: 'shop-a', customerUid: 'customer-a', items: [{ menuItemId: 'fixture-item', nameSnapshot: 'Synthetic dish', imageAssetKey: 'fixture-image.jpg', unitPricePaise: 13000, quantity: 1, lineTotalPaise: 13000, menuRevision: 1 }], currency: 'INR', subtotalPaise: 13000, discountPaise: 0, deliveryFeePaise: 3500, totalPaise: 16500, status: 'food_ready', statusVersion: 4, payment: { status: 'unpaid' }, fulfillment: 'delivery', addressSnapshot: address, createdAt: time, updatedAt: time });
    await setDoc(doc(db, 'orders/not-ready-delivery'), { shopId: 'shop-a', customerUid: 'customer-a', items: [{ menuItemId: 'fixture-item', nameSnapshot: 'Synthetic dish', imageAssetKey: 'fixture-image.jpg', unitPricePaise: 13000, quantity: 1, lineTotalPaise: 13000, menuRevision: 1 }], currency: 'INR', subtotalPaise: 13000, discountPaise: 0, deliveryFeePaise: 3500, totalPaise: 16500, status: 'preparing', statusVersion: 2, payment: { status: 'unpaid' }, fulfillment: 'delivery', addressSnapshot: address, createdAt: time, updatedAt: time });
    await setDoc(doc(db, 'orders/ready-pickup'), { ...order, customerUid: 'customer-a', status: 'food_ready', statusVersion: 4 });
  });
});
afterEach(async () => { await Promise.all([owner?.close(), staff?.close(), outsider?.close(), replacement?.close()]); owner = staff = outsider = replacement = undefined; });

function callable(client) {
  const functions = getFunctions(client.app, 'us-central1'); connectFunctionsEmulator(functions, '127.0.0.1', functionsPort);
  return httpsCallable(functions, 'staffManage');
}
const input = (op, extra = {}) => ({ shopId: 'shop-a', op, ...extra });
const code = expected => error => error.code === `functions/${expected}`;

test('server verifies staff role, assigns only ready delivery orders, and enforces delivery handoffs', async () => {
  const ownerCall = callable(owner), staffCall = callable(staff), outsiderCall = callable(outsider);
  await assert.rejects(outsiderCall(input('access')), code('permission-denied'));
  await assert.rejects(ownerCall(input('access')), code('permission-denied'));
  const team = (await ownerCall(input('team'))).data.members;
  assert.equal(team.length, 2); assert.ok(team.some(member => member.uid === staff.auth.currentUser.uid));
  await assert.rejects(ownerCall(input('assign', { orderId: 'not-ready-delivery', staffUid: staff.auth.currentUser.uid })), code('failed-precondition'));
  const assigned = (await ownerCall(input('assign', { orderId: 'ready-delivery', staffUid: staff.auth.currentUser.uid }))).data;
  assert.deepEqual(assigned.data.delivery, { partnerUid: staff.auth.currentUser.uid, status: 'assigned', statusVersion: 1 });
  await assertFails(getDoc(doc(staff.db, 'orders/ready-delivery')));
  await assert.rejects(staffCall(input('status', { orderId: 'ready-delivery', expectedVersion: 1, status: 'picked_up' })), code('failed-precondition'));
  const list = (await staffCall(input('orders'))).data.orders;
  assert.deepEqual(list.map(item => item.id), ['ready-delivery']);
  await assert.rejects(callable(replacement)(input('status', { orderId: 'ready-delivery', expectedVersion: 1, status: 'accepted' })), code('permission-denied'));
  await assert.rejects(outsiderCall(input('status', { orderId: 'ready-delivery', expectedVersion: 1, status: 'accepted' })), code('permission-denied'));
  const changed = (await staffCall(input('status', { orderId: 'ready-delivery', expectedVersion: 1, status: 'accepted' }))).data.order;
  assert.equal(changed.data.delivery.status, 'accepted'); assert.equal(changed.data.delivery.statusVersion, 2);
  const replay = (await staffCall(input('status', { orderId: 'ready-delivery', expectedVersion: 1, status: 'accepted' }))).data;
  assert.equal(replay.alreadyApplied, true);
  for (const [expectedVersion, status] of [[2, 'picked_up'], [3, 'out_for_delivery'], [4, 'delivered']]) {
    await staffCall(input('status', { orderId: 'ready-delivery', expectedVersion, status }));
  }
  const final = await getDoc(doc(owner.db, 'orders/ready-delivery'));
  assert.equal(final.data().delivery.status, 'delivered'); assert.equal(final.data().delivery.statusVersion, 5);
  assert.equal((await ownerCall(input('team'))).data.members[0].data.active, true);
});

test('owner revocation prevents further staff operations and customer order data stays private', async () => {
  const staffCall = callable(staff), ownerCall = callable(owner);
  await ownerCall(input('assign', { orderId: 'ready-delivery', staffUid: staff.auth.currentUser.uid }));
  await assertFails(getDoc(doc(outsider.db, 'orders/fixture-order')));
  await ownerCall(input('staffActive', { staffUid: staff.auth.currentUser.uid, active: false }));
  await assert.rejects(staffCall(input('orders')), code('permission-denied'));
  await ownerCall(input('staffActive', { staffUid: staff.auth.currentUser.uid, active: true }));
  assert.equal((await staffCall(input('orders'))).data.orders.length, 1);
  await ownerCall(input('removeStaff', { staffUid: staff.auth.currentUser.uid }));
  await assert.rejects(staffCall(input('access')), code('permission-denied'));
  const reassigned = (await ownerCall(input('assign', { orderId: 'ready-delivery', staffUid: replacement.auth.currentUser.uid }))).data;
  assert.equal(reassigned.data.delivery.partnerUid, replacement.auth.currentUser.uid);
  assert.equal((await callable(replacement)(input('orders'))).data.orders.length, 1);
});

test('pickup assignments are rejected, active assignment conflicts fail, and inactive staff can be replaced', async () => {
  const ownerCall = callable(owner);
  await assert.rejects(ownerCall(input('assign', { orderId: 'ready-pickup', staffUid: staff.auth.currentUser.uid })), code('failed-precondition'));
  const initial = (await ownerCall(input('assign', { orderId: 'ready-delivery', staffUid: staff.auth.currentUser.uid }))).data;
  assert.equal(initial.data.delivery.partnerUid, staff.auth.currentUser.uid);
  await assert.rejects(ownerCall(input('assign', { orderId: 'ready-delivery', staffUid: replacement.auth.currentUser.uid })), code('failed-precondition'));
  await ownerCall(input('staffActive', { staffUid: staff.auth.currentUser.uid, active: false }));
  const moved = (await ownerCall(input('assign', { orderId: 'ready-delivery', staffUid: replacement.auth.currentUser.uid }))).data;
  assert.equal(moved.data.delivery.partnerUid, replacement.auth.currentUser.uid);
  assert.equal(moved.data.delivery.statusVersion, 2);
});

import { before, after, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { environment, functionsPort, seed, webClient } from '../../../tests/emulator/helpers.mjs';
import { address, membership, order, time } from '../../../tests/emulator/fixtures.mjs';

let env, owner, outsider;
before(async () => { env = await environment(); });
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await seed(env);
  owner = await webClient(); outsider = await webClient();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, `shops/shop-a/members/${owner.auth.currentUser.uid}`), membership);
    await setDoc(doc(db, 'orders/accepted-order'), { ...order, customerUid: 'customer-a' });
    await setDoc(doc(db, 'orders/rejected-order'), { ...order, customerUid: 'customer-a' });
    await setDoc(doc(db, 'orders/cancelled-delivery'), { ...order, customerUid: 'customer-a', fulfillment: 'delivery', addressSnapshot: address,
      deliveryFeePaise: 3500, totalPaise: 16500, status: 'food_ready', statusVersion: 4,
      delivery: { partnerUid: 'driver-a', status: 'accepted', statusVersion: 2 } });
    await setDoc(doc(db, 'shops/shop-a/members/driver-a'), { role: 'delivery', active: true, grantedBy: owner.auth.currentUser.uid, grantedAt: time, displayName: 'Fixture driver', phoneNumber: '+15550000002' });
    await setDoc(doc(db, 'shops/shop-a/locationShares/delivery-cancelled-delivery'), { kind: 'delivery', ownerUid: 'driver-a', active: true,
      latitude: 10, longitude: 20, accuracyM: 5, expiresAt: time, updatedAt: time });
  });
});
afterEach(async () => { await Promise.all([owner?.close(), outsider?.close()]); owner = outsider = undefined; });

function callable(client) {
  const functions = getFunctions(client.app, 'us-central1'); connectFunctionsEmulator(functions, '127.0.0.1', functionsPort);
  return httpsCallable(functions, 'adminManage');
}
const input = (op, extra = {}) => ({ op, shopId: 'shop-a', ...extra });
const code = expected => error => error.code === `functions/${expected}`;

test('owner decisions and kitchen progression persist trusted order history; non-owner and invalid transitions fail', async () => {
  const ownerCall = callable(owner), outsiderCall = callable(outsider);
  await assert.rejects(outsiderCall(input('status', { orderId: 'accepted-order', expectedVersion: 1, status: 'accepted' })), code('permission-denied'));
  await assert.rejects(ownerCall(input('status', { orderId: 'accepted-order', expectedVersion: 1, status: 'preparing' })), code('failed-precondition'));
  for (const [expectedVersion, status] of [[1, 'accepted'], [2, 'preparing'], [3, 'packed'], [4, 'food_ready']]) {
    await ownerCall(input('status', { orderId: 'accepted-order', expectedVersion, status }));
  }
  const rejected = (await ownerCall(input('status', { orderId: 'rejected-order', expectedVersion: 1, status: 'rejected' }))).data.order;
  assert.equal(rejected.data.status, 'rejected');
  await assert.rejects(ownerCall(input('status', { orderId: 'rejected-order', expectedVersion: 2, status: 'preparing' })), code('failed-precondition'));
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const stored = await getDoc(doc(db, 'orders/accepted-order'));
    assert.equal(stored.data().status, 'food_ready'); assert.equal(stored.data().statusVersion, 5);
    for (let version = 2; version <= 5; version += 1) assert.equal((await getDoc(doc(db, `orders/accepted-order/statusHistory/version-${version}`))).exists(), true);
    assert.equal((await getDoc(doc(db, 'orders/rejected-order/statusHistory/version-2'))).exists(), true);
  });
});

test('owner delivery cancellation writes terminal history and clears location; pickup cancellation is rejected', async () => {
  const ownerCall = callable(owner);
  const result = (await ownerCall(input('deliveryCancel', { orderId: 'cancelled-delivery', expectedVersion: 2 }))).data.order;
  assert.equal(result.data.status, 'cancelled'); assert.equal(result.data.delivery.status, 'cancelled'); assert.equal(result.data.delivery.statusVersion, 3);
  await assert.rejects(ownerCall(input('deliveryCancel', { orderId: 'accepted-order', expectedVersion: 1 })), code('failed-precondition'));
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const share = (await getDoc(doc(db, 'shops/shop-a/locationShares/delivery-cancelled-delivery'))).data();
    assert.equal(share.active, false); assert.equal(share.latitude, null); assert.equal(share.longitude, null);
    assert.equal((await getDoc(doc(db, 'orders/cancelled-delivery/deliveryHistory/version-3'))).exists(), true);
    assert.equal((await getDoc(doc(db, 'orders/cancelled-delivery/statusHistory/version-5'))).exists(), true);
  });
});

test('owner can create a category from a shop image mapping without duplicate names or client-assigned IDs', async () => {
  const ownerCall = callable(owner), outsiderCall = callable(outsider);
  await assert.rejects(outsiderCall(input('categoryCreate', { category: { name: 'Drinks', imageAssetKey: 'fixture-image.jpg' } })), code('permission-denied'));
  const created = (await ownerCall(input('categoryCreate', { category: { name: 'Owner Drinks', imageAssetKey: 'fixture-image.jpg' } }))).data;
  assert.match(created.id, /^[A-Za-z0-9_-]{1,128}$/);
  assert.equal(created.data.name, 'Owner Drinks');
  assert.equal(created.data.imageAssetKey, 'fixture-image.jpg');
  assert.equal(created.data.isActive, true);
  assert.equal(created.data.sortOrder, 2);
  await assert.rejects(ownerCall(input('categoryCreate', { category: { name: ' owner drinks ', imageAssetKey: 'fixture-image.jpg' } })), code('already-exists'));
  await assert.rejects(ownerCall(input('categoryCreate', { category: { name: 'Another', imageAssetKey: 'unapproved.jpg' } })), code('failed-precondition'));
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    assert.equal((await getDoc(doc(db, 'shops/shop-a'))).data().menuVersion, 2);
    assert.equal((await getDoc(doc(db, `shops/shop-a/menuCategories/${created.id}`))).exists(), true);
  });
});

test('delivery cannot be enabled until an owner configures at least one active pincode zone', async () => {
  const ownerCall = callable(owner);
  const readShop = async () => {
    let result;
    await env.withSecurityRulesDisabled(async context => { result = (await getDoc(doc(context.firestore(), 'shops/shop-a'))).data(); });
    return result;
  };
  const initial = await readShop();
  const disabled = (await ownerCall(input('shop', { expectedUpdatedAt: initial.updatedAt, patch: { deliveryEnabled: false } }))).data;
  await assert.rejects(ownerCall(input('shop', { expectedUpdatedAt: disabled.data.updatedAt, patch: { deliveryEnabled: true } })), code('failed-precondition'));
  const withZone = (await ownerCall(input('shop', { expectedUpdatedAt: disabled.data.updatedAt, patch: { deliveryZones: [
    { id: 'owner-zone', name: 'Owner configured zone', pincodes: ['560001'], feePaise: 0,
      freeDeliveryThresholdPaise: null, minimumOrderPaise: null, isActive: true },
  ] } }))).data;
  const enabled = (await ownerCall(input('shop', { expectedUpdatedAt: withZone.data.updatedAt, patch: { deliveryEnabled: true } }))).data;
  assert.equal(enabled.data.deliveryEnabled, true);
  assert.equal(enabled.data.deliveryZones[0].pincodes[0], '560001');
});

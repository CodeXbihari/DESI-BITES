import { before, after, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { signOut } from 'firebase/auth';
import { environment, functionsPort, seed, webClient } from '../../../tests/emulator/helpers.mjs';
import { address, membership, order, time } from '../../../tests/emulator/fixtures.mjs';

let env, customer, owner, driver, outsider;
before(async () => { env = await environment(); });
after(async () => { await Promise.all([customer?.close(), owner?.close(), driver?.close(), outsider?.close()]); await env?.cleanup(); });
beforeEach(async () => {
  await Promise.all([customer?.close(), owner?.close(), driver?.close(), outsider?.close()]);
  customer = owner = driver = outsider = undefined;
  await seed(env);
  customer = await webClient(); owner = await webClient(); driver = await webClient(); outsider = await webClient();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, `shops/shop-a/members/${owner.auth.currentUser.uid}`), membership);
    await setDoc(doc(db, `shops/shop-a/members/${driver.auth.currentUser.uid}`), { role: 'delivery', active: true,
      grantedBy: owner.auth.currentUser.uid, grantedAt: time, displayName: 'Test driver', phoneNumber: '+15550000003' });
    await setDoc(doc(db, 'orders/location-delivery'), { ...order, customerUid: customer.auth.currentUser.uid, fulfillment: 'delivery', addressSnapshot: address,
      deliveryFeePaise: 3500, totalPaise: 16500, status: 'food_ready', statusVersion: 4,
      delivery: { partnerUid: driver.auth.currentUser.uid, status: 'assigned', statusVersion: 1 } });
    await setDoc(doc(db, 'orders/location-pickup'), { ...order, customerUid: customer.auth.currentUser.uid });
  });
});
afterEach(async () => { await Promise.all([customer?.close(), owner?.close(), driver?.close(), outsider?.close()]); customer = owner = driver = outsider = undefined; });

function callable(client, name) {
  const functions = getFunctions(client.app, 'us-central1'); connectFunctionsEmulator(functions, '127.0.0.1', functionsPort);
  return httpsCallable(functions, name);
}
const location = client => callable(client, 'locationManage');
const staff = client => callable(client, 'staffManage');
const data = (op, extra = {}) => ({ op, shopId: 'shop-a', ...extra });
const code = expected => error => error.code === `functions/${expected}`;

test('delivery location requires an active assignment and pickup handoff; customer tracking is owner-scoped', async () => {
  const driverLocation = location(driver), driverStaff = staff(driver), customerLocation = location(customer), outsiderLocation = location(outsider);
  await assert.rejects(driverLocation(data('start', { orderId: 'location-delivery', kind: 'delivery', consent: true })), code('failed-precondition'));
  await assert.rejects(outsiderLocation(data('delivery', { orderId: 'location-delivery' })), code('not-found'));
  assert.deepEqual((await location(owner)(data('list', { kind: 'delivery' }))).data.shares, []);

  await driverStaff(data('status', { orderId: 'location-delivery', expectedVersion: 1, status: 'accepted' }));
  await driverStaff(data('status', { orderId: 'location-delivery', expectedVersion: 2, status: 'picked_up' }));
  await driverLocation(data('start', { orderId: 'location-delivery', kind: 'delivery', consent: true }));
  await driverLocation(data('update', { orderId: 'location-delivery', kind: 'delivery', point: { latitude: 12.9, longitude: 77.6, accuracyM: 9 } }));
  const view = (await customerLocation(data('delivery', { orderId: 'location-delivery' }))).data;
  assert.equal(view.location.latitude, 12.9); assert.equal(view.location.longitude, 77.6); assert.equal(view.deliveryStatus, 'picked_up');
  const rows = (await location(owner)(data('list', { kind: 'delivery' }))).data.shares;
  assert.equal(rows.some(row => row.orderId === 'location-delivery' && row.location?.latitude === 12.9), true);
});

test('pickup sharing requires consent and customer identity; expiry blocks tracking and clears stored coordinates', async () => {
  const customerLocation = location(customer), outsiderLocation = location(outsider), ownerLocation = location(owner);
  await assert.rejects(customerLocation(data('start', { orderId: 'location-pickup', kind: 'pickup', consent: false })), code('failed-precondition'));
  await assert.rejects(outsiderLocation(data('start', { orderId: 'location-pickup', kind: 'pickup', consent: true })), code('permission-denied'));
  await customerLocation(data('start', { orderId: 'location-pickup', kind: 'pickup', consent: true }));
  await customerLocation(data('update', { orderId: 'location-pickup', kind: 'pickup', point: { latitude: 13, longitude: 78, accuracyM: 10 } }));
  await assert.rejects(outsiderLocation(data('mine', { orderId: 'location-pickup', kind: 'pickup' })), code('permission-denied'));
  const path = 'shops/shop-a/locationShares/pickup-location-pickup';
  await env.withSecurityRulesDisabled(async context => updateDoc(doc(context.firestore(), path), { expiresAt: Timestamp.fromMillis(Date.now() - 1) }));
  assert.equal((await customerLocation(data('mine', { orderId: 'location-pickup', kind: 'pickup' }))).data.active, false);
  const rows = (await ownerLocation(data('list', { kind: 'pickup' }))).data.shares;
  assert.equal(rows.find(row => row.orderId === 'location-pickup').active, false);
  await env.withSecurityRulesDisabled(async context => {
    const share = (await getDoc(doc(context.firestore(), path))).data();
    assert.equal(share.active, false); assert.equal(share.latitude, null); assert.equal(share.longitude, null);
  });
});

test('location callable rejects signed-out users', async () => {
  const functions = getFunctions(outsider.app, 'us-central1'); connectFunctionsEmulator(functions, '127.0.0.1', functionsPort);
  const call = httpsCallable(functions, 'locationManage');
  await signOut(outsider.auth);
  await assert.rejects(call(data('list', { kind: 'pickup' })), code('unauthenticated'));
});

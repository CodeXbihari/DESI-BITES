import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { readFile } from 'node:fs/promises';

const projectId = 'demo-desi-bites-stage5-test';
let env;
before(async () => {
  assert.equal(process.env.DESII_STAGE5_ISOLATED_TEST, '1');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8180');
  const rules = await readFile(new URL('../../firestore.production.rules', import.meta.url), 'utf8');
  env = await initializeTestEnvironment({ projectId, firestore: { host: '127.0.0.1', port: 8180, rules } });
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'shops/prod-rules-test'), {
      name: 'Synthetic rules shop', currency: 'INR', timezone: 'Asia/Kolkata', acceptsOrders: false,
      deliveryEnabled: false, fulfillmentOptions: ['pickup'], menuVersion: 1,
      createdAt: new Date(1), updatedAt: new Date(1),
    });
    await setDoc(doc(db, 'shops/prod-rules-test/private/settings'), { contactEmail: 'private@example.invalid' });
    await setDoc(doc(db, 'shops/prod-rules-test/members/owner'), { role: 'owner', active: true });
    await setDoc(doc(db, 'shops/prod-rules-test/menuCategories/active'), { isActive: true, name: 'Synthetic' });
    await setDoc(doc(db, 'shops/prod-rules-test/menuCategories/inactive'), { isActive: false, name: 'Hidden' });
    await setDoc(doc(db, 'shops/prod-rules-test/menuItems/published'), { published: true, name: 'Visible' });
    await setDoc(doc(db, 'shops/prod-rules-test/menuItems/draft'), { published: false, name: 'Draft' });
    await setDoc(doc(db, 'users/customer/addresses/home'), { label: 'Home' });
    await setDoc(doc(db, 'orders/owned'), { shopId: 'prod-rules-test', customerUid: 'customer' });
    await setDoc(doc(db, 'orders/foreign'), { shopId: 'prod-rules-test', customerUid: 'other' });
  });
});
after(async () => { await env?.cleanup(); });

test('production rules expose only approved shop/menu fields and enforce customer query constraints', async () => {
  const customer = env.authenticatedContext('customer').firestore();
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'shops/prod-rules-test')));
  await assertSucceeds(getDoc(doc(customer, 'shops/prod-rules-test')));
  await assertFails(getDoc(doc(customer, 'shops/prod-rules-test/private/settings')));
  await assertSucceeds(getDoc(doc(customer, 'shops/prod-rules-test/menuItems/published')));
  await assertFails(getDoc(doc(customer, 'shops/prod-rules-test/menuItems/draft')));
  await assertSucceeds(getDocs(query(collection(customer, 'shops/prod-rules-test/menuItems'), where('published', '==', true))));
  await assertSucceeds(getDocs(query(collection(customer, 'shops/prod-rules-test/menuCategories'), where('isActive', '==', true))));
});

test('owner rules keep production data server-managed while limiting owner reads to owned shop', async () => {
  const owner = env.authenticatedContext('owner').firestore();
  await assertSucceeds(getDoc(doc(owner, 'shops/prod-rules-test/private/settings')));
  await assertSucceeds(getDoc(doc(owner, 'shops/prod-rules-test/menuItems/draft')));
  await assertFails(updateDoc(doc(owner, 'shops/prod-rules-test'), { acceptsOrders: true }));
  await assertFails(setDoc(doc(owner, 'shops/prod-rules-test/menuItems/new'), { published: true }));
  await assertFails(deleteDoc(doc(owner, 'shops/prod-rules-test/members/owner')));
});

test('production rules scope orders and deny direct payment, location and notification access', async () => {
  const customer = env.authenticatedContext('customer').firestore();
  const owner = env.authenticatedContext('owner').firestore();
  await assertSucceeds(getDoc(doc(customer, 'orders/owned')));
  await assertFails(getDoc(doc(customer, 'orders/foreign')));
  await assertSucceeds(getDoc(doc(owner, 'orders/owned')));
  for (const path of [
    'shops/prod-rules-test/locationShares/live', 'paymentIntents/payment',
    'paymentRefunds/refund', 'notificationTokens/token',
    'notificationOutbox/event', 'notificationOutbox/event/deliveries/device',
  ]) {
    await assertFails(getDoc(doc(owner, path)));
    await assertFails(setDoc(doc(owner, path), { value: 'forbidden' }));
  }
  await assertFails(setDoc(doc(customer, 'orders/forged'), { shopId: 'prod-rules-test', customerUid: 'customer' }));
});

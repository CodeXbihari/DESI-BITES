import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { environment, functionsPort, projectId, seed, webClient } from '../../../tests/emulator/helpers.mjs';
import { address, time } from '../../../tests/emulator/fixtures.mjs';

let env, client, notify;
before(async () => { env = await environment(); });
after(async () => { await client?.close(); await env?.cleanup(); });
beforeEach(async () => {
  await client?.close(); client = undefined;
  await seed(env);
  client = await webClient();
  const functions = getFunctions(client.app, 'us-central1'); connectFunctionsEmulator(functions, '127.0.0.1', functionsPort);
  notify = httpsCallable(functions, 'notificationManage');
});

test('notification token registration is authenticated, UID-bound, private and removable', async () => {
  const token = 'stage5-test-device-token-123456789';
  await notify({ op: 'register', token, platform: 'android' });
  const tokenId = createHash('sha256').update(token).digest('hex');
  await env.withSecurityRulesDisabled(async context => {
    const stored = await getDoc(doc(context.firestore(), `notificationTokens/${tokenId}`));
    assert.equal(stored.data().uid, client.auth.currentUser.uid);
    assert.equal(stored.data().platform, 'android');
    assert.equal(stored.data().token, token);
  });
  const response = await fetch(`http://127.0.0.1:${functionsPort}/${projectId}/us-central1/notificationManage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer invalid-token' }, body: JSON.stringify({ data: { op: 'getPreferences' } }),
  });
  assert.equal(response.status, 401);
  await notify({ op: 'unregister', token });
  await env.withSecurityRulesDisabled(async context => assert.equal((await getDoc(doc(context.firestore(), `notificationTokens/${tokenId}`))).exists(), false));
});

test('order status writes create deterministic server-only events and emulator dispatch never reaches FCM', async () => {
  const uid = client.auth.currentUser.uid;
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'orders/stage5-notification-order'), { shopId: 'shop-a', customerUid: uid, status: 'placed', statusVersion: 1, fulfillment: 'pickup', addressSnapshot: address, createdAt: time, updatedAt: time });
    await updateDoc(doc(db, 'orders/stage5-notification-order'), { status: 'accepted', statusVersion: 2, updatedAt: time });
  });
  const eventId = createHash('sha256').update(`order:stage5-notification-order:status-2:customer:${uid}`).digest('hex');
  let outbox, observed = [];
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 250));
    await env.withSecurityRulesDisabled(async context => {
      outbox = await getDoc(doc(context.firestore(), `notificationOutbox/${eventId}`));
      observed = (await getDocs(collection(context.firestore(), 'notificationOutbox'))).docs.map(item => ({ id: item.id, ...item.data() }));
    });
    if (outbox.exists() && outbox.data().status === 'suppressed') break;
  }
  assert.equal(outbox?.exists(), true, `trusted order update should produce event ${eventId}; observed ${JSON.stringify(observed)}`);
  assert.equal(outbox.data().type, 'order_accepted');
  assert.equal(outbox.data().recipientUid, uid);
  assert.equal(outbox.data().status, 'suppressed');
  assert.deepEqual(Object.keys(outbox.data()).sort(), ['audience', 'createdAt', 'dispatchedAt', 'expiresAt', 'id', 'orderId', 'recipientUid', 'sentCount', 'shopId', 'status', 'statusVersion', 'type'].sort());
});

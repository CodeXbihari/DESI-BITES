import { createHash } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { Timestamp } from 'firebase-admin/firestore';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { Entity, MenuCategory, MenuItem, Order, OrderStatus, Instant, Shop } from '../../src/backend/types.ts';
import { exact, record, id, integer, instant, text, validateCategory, validateDeliveryZones, validateHistory, validateMembership, validateOrder, validateShop } from '../../src/backend/validation.ts';
import { normalize, menuEntity } from '../../src/backend/firestore/mappers.ts';
import type { QuoteRequest } from './quoteService.ts';
import { logOperationalFailure } from './safeLog.ts';

const NEXT: Partial<Record<OrderStatus, OrderStatus>> = { placed: 'accepted', accepted: 'preparing', preparing: 'packed', packed: 'food_ready' };
export function validateAdminTransition(from: OrderStatus, to: unknown): OrderStatus {
  const valid = NEXT[from] === to || (from === 'placed' && to === 'rejected');
  if (!valid) throw new HttpsError('failed-precondition', 'Only the next permitted order decision or kitchen status is permitted.');
  return to as OrderStatus;
}
export function validateAdminMenuPatch(value: unknown) {
  const patch = record(value), keys = Object.keys(patch);
  if (!keys.length || keys.some(key => !['name', 'description', 'pricePaise', 'available', 'isVeg', 'availabilityNote', 'categoryId'].includes(key))) throw new Error('Protected menu fields cannot be changed.');
  if ('name' in patch) text(patch.name, 1, 200);
  if ('description' in patch) text(patch.description, 0, 2000);
  if ('availabilityNote' in patch) text(patch.availabilityNote, 0, 500);
  if ('pricePaise' in patch) integer(patch.pricePaise, 1);
  if ('categoryId' in patch) id(patch.categoryId);
  for (const key of ['available', 'isVeg']) if (key in patch && typeof patch[key] !== 'boolean') throw new Error('Invalid menu boolean.');
  return patch;
}
export function validateAdminMenuCreate(value: unknown) {
  const data = exact(value, ['name', 'description', 'pricePaise', 'availabilityNote', 'isVeg', 'available', 'categoryId']);
  text(data.name, 1, 200); text(data.description, 0, 2000); text(data.availabilityNote, 0, 500);
  integer(data.pricePaise, 1); id(data.categoryId);
  if (typeof data.isVeg !== 'boolean' || typeof data.available !== 'boolean') throw new Error('Invalid menu item state.');
  return data as { name: string; description: string; pricePaise: number; availabilityNote: string; isVeg: boolean; available: boolean; categoryId: string };
}
export function validateAdminCategoryCreate(value: unknown) {
  const data = exact(value, ['name', 'imageAssetKey']);
  text(data.name, 1, 120); text(data.imageAssetKey, 1, 300);
  return data as { name: string; imageAssetKey: string };
}
export function validateAdminShopPatch(value: unknown) {
  const patch = record(value), keys = Object.keys(patch);
  if (!keys.length || keys.some(key => !['acceptsOrders', 'deliveryEnabled', 'shopLocation', 'deliveryZones'].includes(key))) throw new Error('Invalid shop state.');
  for (const key of ['acceptsOrders', 'deliveryEnabled']) if (key in patch && typeof patch[key] !== 'boolean') throw new Error('Invalid shop state.');
  if ('shopLocation' in patch && patch.shopLocation !== null) {
    const point = exact(patch.shopLocation, ['latitude', 'longitude']);
    if (typeof point.latitude !== 'number' || !Number.isFinite(point.latitude) || point.latitude < -90 || point.latitude > 90
      || typeof point.longitude !== 'number' || !Number.isFinite(point.longitude) || point.longitude < -180 || point.longitude > 180) throw new Error('Invalid shop location.');
  }
  if ('deliveryZones' in patch) validateDeliveryZones(patch.deliveryZones);
  return patch as { acceptsOrders?: boolean; deliveryEnabled?: boolean; shopLocation?: { latitude: number; longitude: number } | null; deliveryZones?: import('../../src/backend/types.ts').DeliveryZone[] };
}
function snapshot(doc: { id: string; data(): unknown }) { return { id: doc.id, data: normalize(doc.data()) }; }
function conflict(): never { throw new HttpsError('aborted', 'Data changed. Refresh before trying again.'); }
function sameTime(a: unknown, b: unknown) { instant(a); instant(b); return (a as Instant).seconds === (b as Instant).seconds && (a as Instant).nanoseconds === (b as Instant).nanoseconds; }

export function createAdminHandler(db: Firestore, customer: (uid: string) => Promise<{ displayName?: string | null; phoneNumber?: string | null }>, options: { requirePaidOrders?: boolean } = {}) {
  return async (request: QuoteRequest): Promise<unknown> => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in to access shop management.');
    let input: Record<string, unknown>, uid: string, shopId: string, op: string;
    try {
      input = record(request.data); uid = id(request.auth.uid); shopId = id(input.shopId);
      text(input.op, 1, 40); op = input.op;
    } catch { throw new HttpsError('invalid-argument', 'Invalid shop request.'); }
    const shopPath = `shops/${shopId}`, member = db.doc(`${shopPath}/members/${uid}`);
    async function authorize(tx?: Transaction) {
      const doc = tx ? await tx.get(member) : await member.get();
      if (!doc.exists) throw new HttpsError('permission-denied', 'Active shop administrator membership is required.');
      const data = normalize(doc.data()) as { role: string; active: boolean };
      try { validateMembership(data); }
      catch { throw new HttpsError('permission-denied', 'Active shop administrator membership is required.'); }
      if (data.role !== 'owner' || data.active !== true) throw new HttpsError('permission-denied', 'Active shop administrator membership is required.');
    }
    try {
      // Authorization precedes every read, including bootstrap and aggregation.
      await authorize();
      if (op === 'access') {
        exact(input, ['op', 'shopId']);
        const shop = await db.doc(shopPath).get(); if (!shop.exists) throw new HttpsError('not-found', 'Shop not found.');
        const data = normalize(shop.data()); validateShop(data); await authorize();
        return { shop: { id: shopId, data }, role: 'owner', uid };
      }
      if (op === 'bootstrap') {
        exact(input, ['op', 'shopId', 'period']);
        if (!['all', 'today', 'week', 'month'].includes(input.period as string)) throw new Error('Invalid period.');
        const [shop, menu, categories] = await Promise.all([db.doc(shopPath).get(), db.collection(`${shopPath}/menuItems`).orderBy('sortOrder').get(), db.collection(`${shopPath}/menuCategories`).orderBy('sortOrder').get()]);
        if (!shop.exists) throw new HttpsError('not-found', 'Shop not found.');
        validateShop(normalize(shop.data()));
        let query = db.collection('orders').where('shopId', '==', shopId);
        if (input.period !== 'all') {
          const local = new Date(Date.now() + 19800000);
          let start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 19800000;
          if (input.period === 'week') start -= ((local.getUTCDay() + 6) % 7) * 86400000;
          if (input.period === 'month') start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - 19800000;
          query = query.where('createdAt', '>=', Timestamp.fromMillis(start)).where('createdAt', '<=', Timestamp.now());
        }
        const statuses = ['placed', 'accepted', 'rejected', 'preparing', 'packed', 'food_ready', 'completed', 'cancelled'];
        const counts = await Promise.all([query.count().get(), ...statuses.map(status => query.where('status', '==', status).count().get())]);
        const items = menu.docs.map(doc => menuEntity(doc.id, normalize(doc.data())));
        const cats = categories.docs.map(doc => { const value = snapshot(doc); validateCategory(value.data); return value; });
        await authorize();
        return { shop: snapshot(shop), menu: items, categories: cats, period: input.period,
          counts: Object.fromEntries(['total', ...statuses].map((key, n) => [key, counts[n].data().count])) };
      }
      if (op === 'orders') {
        exact(input, ['op', 'shopId', 'status', 'afterId']);
        if (!['all', 'placed', 'accepted', 'rejected', 'preparing', 'packed', 'food_ready', 'completed', 'cancelled'].includes(input.status as string)) throw new Error('Invalid status.');
        let query = db.collection('orders').where('shopId', '==', shopId).orderBy('createdAt', 'desc').orderBy('__name__');
        if (input.status !== 'all') query = query.where('status', '==', input.status);
        if (input.afterId !== null) {
          const cursor = await db.doc(`orders/${id(input.afterId)}`).get();
          if (!cursor.exists || cursor.data()?.shopId !== shopId) throw new HttpsError('invalid-argument', 'Invalid order cursor.');
          query = query.startAfter(cursor);
        }
        const docs = await query.limit(20).get();
        const orders = docs.docs.map(doc => { const value = snapshot(doc); validateOrder(value.data); return value; });
        const customers = await Promise.all([...new Set(orders.map(item => (item.data as Order).customerUid))].map(async customerUid => {
          const profile = await db.doc(`users/${customerUid}`).get();
          return { uid: customerUid, displayName: typeof profile.data()?.displayName === 'string' ? profile.data()!.displayName : null };
        }));
        await authorize(); return { orders, customers, more: docs.size === 20 };
      }
      if (op === 'customerOrders') {
        exact(input, ['op', 'shopId', 'customerUid', 'afterId']);
        const customerUid = id(input.customerUid);
        let query = db.collection('orders').where('shopId', '==', shopId).where('customerUid', '==', customerUid)
          .orderBy('createdAt', 'desc').orderBy('__name__');
        if (input.afterId !== null) {
          const cursor = await db.doc(`orders/${id(input.afterId)}`).get();
          if (!cursor.exists || cursor.data()?.shopId !== shopId || cursor.data()?.customerUid !== customerUid) throw new HttpsError('invalid-argument', 'Invalid order cursor.');
          query = query.startAfter(cursor);
        }
        const docs = await query.limit(20).get();
        const orders = docs.docs.map(doc => { const value = snapshot(doc); validateOrder(value.data); return value; });
        await authorize(); return { orders, more: docs.size === 20 };
      }
      if (op === 'order') {
        exact(input, ['op', 'shopId', 'orderId', 'historyAfter']);
        const orderId = id(input.orderId), order = await db.doc(`orders/${orderId}`).get();
        if (!order.exists || order.data()?.shopId !== shopId) throw new HttpsError('not-found', 'Order not found in this shop.');
        const entity = snapshot(order); validateOrder(entity.data);
        let query = order.ref.collection('statusHistory').orderBy('statusVersion');
        if (input.historyAfter !== null) { integer(input.historyAfter, 1); query = query.where('statusVersion', '>', input.historyAfter); }
        const events = await query.limit(50).get();
        const history = events.docs.map(doc => { const value = snapshot(doc); validateHistory(value.data); return value; });
        const data = entity.data as Order, profile = await db.doc(`users/${data.customerUid}`).get();
        let identity: { displayName?: string | null; phoneNumber?: string | null } = {};
        try { identity = await customer(data.customerUid); } catch (error) {
          if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
        }
        await authorize();
        return { order: entity, history, more: events.size === 50, customer: { uid: data.customerUid,
          displayName: profile.data()?.displayName ?? identity.displayName ?? null, phoneNumber: identity.phoneNumber ?? null } };
      }
      if (op === 'status') {
        exact(input, ['op', 'shopId', 'orderId', 'expectedVersion', 'status']);
        const orderId = id(input.orderId); integer(input.expectedVersion, 1);
        if (!['accepted', 'rejected', 'preparing', 'packed', 'food_ready'].includes(input.status as string)) throw new Error('Invalid target status.');
        const expected = input.expectedVersion, toStatus = input.status as OrderStatus; integer(expected + 1, 1);
        return await db.runTransaction(async tx => {
          await authorize(tx);
          const ref = db.doc(`orders/${orderId}`), event = ref.collection('statusHistory').doc(`version-${expected + 1}`);
          const [doc, previousEvent] = await Promise.all([tx.get(ref), tx.get(event)]);
          if (!doc.exists || doc.data()?.shopId !== shopId) throw new HttpsError('not-found', 'Order not found in this shop.');
          const order = normalize(doc.data()) as Order; validateOrder(order);
          if (options.requirePaidOrders && toStatus !== 'rejected' && order.payment.status !== 'paid') throw new HttpsError('failed-precondition', 'Only a verified paid order can enter kitchen preparation.');
          if (previousEvent.exists) {
            const history = normalize(previousEvent.data()) as { actorUid: string; toStatus: string; statusVersion: number }; validateHistory(history);
            if (history.actorUid === uid && history.toStatus === toStatus && history.statusVersion === expected + 1) return { order: snapshot(doc), alreadyApplied: true };
            conflict();
          }
          if (order.statusVersion !== expected) conflict();
          validateAdminTransition(order.status, toStatus);
          const now = Timestamp.now();
          tx.update(ref, { status: toStatus, statusVersion: expected + 1, updatedAt: now });
          tx.create(event, { fromStatus: order.status, toStatus, actorUid: uid, actorRole: 'owner', statusVersion: expected + 1, createdAt: now });
          return { order: { id: orderId, data: { ...order, status: toStatus, statusVersion: expected + 1, updatedAt: normalize(now) } }, alreadyApplied: false };
        });
      }
      if (op === 'pickupLifecycle') {
        exact(input, ['op', 'shopId', 'orderId', 'expectedStatus', 'status']);
        const orderId = id(input.orderId), target = input.status;
        if (input.expectedStatus !== 'awaiting_collection' || !['collected', 'cancelled'].includes(target as string)) throw new HttpsError('invalid-argument', 'Invalid pickup completion request.');
        return await db.runTransaction(async tx => {
          await authorize(tx);
          const ref = db.doc(`orders/${orderId}`), event = ref.collection('pickupHistory').doc('terminal');
          const locationRef = db.doc(`${shopPath}/locationShares/pickup-${orderId}`);
          const [doc, existingEvent, location] = await Promise.all([tx.get(ref), tx.get(event), tx.get(locationRef)]);
          if (!doc.exists || doc.data()?.shopId !== shopId) throw new HttpsError('not-found', 'Pickup order not found in this shop.');
          const order = normalize(doc.data()) as Order; validateOrder(order);
          if (order.fulfillment !== 'pickup') throw new HttpsError('failed-precondition', 'Only pickup orders can be completed here.');
          const current = order.pickupStatus ?? 'awaiting_collection';
          if (current === target) return { order: snapshot(doc), alreadyApplied: true };
          if (current !== input.expectedStatus) conflict();
          if (target === 'collected' && order.status !== 'food_ready') throw new HttpsError('failed-precondition', 'Mark the order ready before collection.');
          if (['completed', 'rejected', 'cancelled'].includes(order.status)) throw new HttpsError('failed-precondition', 'This order is already complete or cancelled.');
          const nextStatus = target === 'collected' ? 'completed' : 'cancelled';
          const statusVersion = order.statusVersion + 1;
          const statusEvent = ref.collection('statusHistory').doc(`version-${statusVersion}`);
          const existingStatusEvent = await tx.get(statusEvent);
          if (existingStatusEvent.exists) conflict();
          const now = Timestamp.now();
          tx.update(ref, { pickupStatus: target, status: nextStatus, statusVersion, updatedAt: now });
          if (!existingEvent.exists) tx.create(event, { actorUid: uid, fromStatus: current, toStatus: target, createdAt: now });
          tx.create(statusEvent, { actorUid: uid, actorRole: 'owner', fromStatus: order.status, toStatus: nextStatus, statusVersion, createdAt: now });
          if (location.exists && location.data()?.active === true) tx.update(locationRef, { active: false, latitude: null, longitude: null, accuracyM: null, stoppedAt: now });
          return { order: { id: orderId, data: { ...order, pickupStatus: target, status: nextStatus, statusVersion, updatedAt: normalize(now) } }, alreadyApplied: false };
        });
      }
      if (op === 'deliveryCancel') {
        exact(input, ['op', 'shopId', 'orderId', 'expectedVersion']);
        const orderId = id(input.orderId); integer(input.expectedVersion, 1);
        return await db.runTransaction(async tx => {
          await authorize(tx);
          const ref = db.doc(`orders/${orderId}`), locationRef = db.doc(`${shopPath}/locationShares/delivery-${orderId}`);
          const [doc, location] = await Promise.all([tx.get(ref), tx.get(locationRef)]);
          if (!doc.exists || doc.data()?.shopId !== shopId) throw new HttpsError('not-found', 'Delivery order not found in this shop.');
          const order = normalize(doc.data()) as Order; validateOrder(order);
          if (order.fulfillment !== 'delivery' || !order.delivery || order.delivery.status === 'delivered') throw new HttpsError('failed-precondition', 'Only an active delivery can be cancelled.');
          if (order.delivery.status === 'cancelled') return { order: snapshot(doc), alreadyApplied: true };
          if (order.delivery.statusVersion !== input.expectedVersion) conflict();
          if (['completed', 'rejected', 'cancelled'].includes(order.status)) throw new HttpsError('failed-precondition', 'This order is already complete or cancelled.');
          const version = order.delivery.statusVersion + 1, statusVersion = order.statusVersion + 1, now = Timestamp.now(), next = { ...order.delivery, status: 'cancelled' as const, statusVersion: version };
          const statusEvent = ref.collection('statusHistory').doc(`version-${statusVersion}`);
          const previousStatusEvent = await tx.get(statusEvent);
          if (previousStatusEvent.exists) conflict();
          tx.update(ref, { delivery: next, status: 'cancelled', statusVersion, updatedAt: now });
          tx.create(ref.collection('deliveryHistory').doc(`version-${version}`), { actorUid: uid, fromStatus: order.delivery.status, toStatus: 'cancelled', statusVersion: version, createdAt: now });
          tx.create(statusEvent, { actorUid: uid, actorRole: 'owner', fromStatus: order.status, toStatus: 'cancelled', statusVersion, createdAt: now });
          if (location.exists && location.data()?.active === true) tx.update(locationRef, { active: false, latitude: null, longitude: null, accuracyM: null, stoppedAt: now });
          return { order: { id: orderId, data: { ...order, delivery: next, status: 'cancelled', statusVersion, updatedAt: normalize(now) } }, alreadyApplied: false };
        });
      }
      if (op === 'menuCreate') {
        exact(input, ['op', 'shopId', 'item']);
        const item = validateAdminMenuCreate(input.item);
        const shopRef = db.doc(shopPath), itemRef = db.collection(`${shopPath}/menuItems`).doc();
        return await db.runTransaction(async tx => {
          await authorize(tx);
          const shopDoc = await tx.get(shopRef);
          if (!shopDoc.exists) throw new HttpsError('not-found', 'Shop not found.');
          const shop = normalize(shopDoc.data()) as { menuVersion: number };
          validateShop(normalize(shopDoc.data()));
          const categoryRef = db.doc(`${shopPath}/menuCategories/${item.categoryId}`);
          const categoryDoc = await tx.get(categoryRef);
          if (!categoryDoc.exists) throw new HttpsError('failed-precondition', 'Choose an existing shop category.');
          const category = normalize(categoryDoc.data()) as MenuCategory; validateCategory(category);
          if (category.isActive !== true) throw new HttpsError('failed-precondition', 'Choose an active menu category.');
          const latest = await tx.get(db.collection(`${shopPath}/menuItems`).orderBy('sortOrder', 'desc').limit(1));
          const sortOrder = latest.empty ? 0 : (normalize(latest.docs[0].data()) as MenuItem).sortOrder + 1;
          integer(sortOrder);
          integer(shop.menuVersion + 1, 1);
          const now = Timestamp.now();
          const data = { ...item, currency: 'INR' as const, imageAssetKey: category.imageAssetKey as string,
            published: true, sortOrder, revision: 1, createdAt: now, updatedAt: now };
          menuEntity(itemRef.id, normalize(data));
          tx.create(itemRef, data);
          tx.update(shopRef, { menuVersion: shop.menuVersion + 1, updatedAt: now });
          return { id: itemRef.id, data: normalize(data) };
        });
      }
      if (op === 'categoryCreate') {
        exact(input, ['op', 'shopId', 'category']);
        const category = validateAdminCategoryCreate(input.category);
        const normalizedName = category.name.trim().normalize('NFKC').toLocaleLowerCase('en-IN');
        const categoryId = `cat-${createHash('sha256').update(normalizedName).digest('hex')}`;
        const shopRef = db.doc(shopPath), categoryRef = db.doc(`${shopPath}/menuCategories/${categoryId}`);
        return await db.runTransaction(async tx => {
          await authorize(tx);
          const [shopDoc, categories] = await Promise.all([
            tx.get(shopRef), tx.get(db.collection(`${shopPath}/menuCategories`)),
          ]);
          if (!shopDoc.exists) throw new HttpsError('not-found', 'Shop not found.');
          const shop = normalize(shopDoc.data()) as { menuVersion: number };
          validateShop(normalize(shopDoc.data()));
          const existing = categories.docs.map(doc => ({ id: doc.id, data: normalize(doc.data()) as MenuCategory }));
          existing.forEach(item => validateCategory(item.data));
          if (existing.some(item => item.data.name.trim().normalize('NFKC').toLocaleLowerCase('en-IN') === normalizedName)) {
            throw new HttpsError('already-exists', 'A menu category with this name already exists.');
          }
          if (!existing.some(item => item.data.imageAssetKey === category.imageAssetKey)) {
            throw new HttpsError('failed-precondition', 'Choose an image mapping already used by this shop.');
          }
          const sortOrder = existing.reduce((highest, item) => Math.max(highest, item.data.sortOrder), -1) + 1;
          integer(sortOrder); integer(shop.menuVersion + 1, 1);
          const now = Timestamp.now();
          const data: MenuCategory = { name: category.name.trim(), sortOrder, isActive: true,
            imageAssetKey: category.imageAssetKey, createdAt: now, updatedAt: now };
          validateCategory(normalize(data));
          // A deterministic, server-generated document ID prevents concurrent
          // duplicate names from creating separate documents.
          tx.create(categoryRef, data);
          tx.update(shopRef, { menuVersion: shop.menuVersion + 1, updatedAt: now });
          return { id: categoryRef.id, data: normalize(data) };
        });
      }
      if (op === 'menu' || op === 'category' || op === 'shop') {
        if (op === 'menu') exact(input, ['op', 'shopId', 'itemId', 'expectedRevision', 'patch']);
        else if (op === 'category') exact(input, ['op', 'shopId', 'categoryId', 'expectedUpdatedAt', 'patch']);
        else exact(input, ['op', 'shopId', 'expectedUpdatedAt', 'patch']);
        const patch = op === 'menu' ? validateAdminMenuPatch(input.patch) : op === 'shop' ? validateAdminShopPatch(input.patch) : record(input.patch);
        if (op === 'menu') integer(input.expectedRevision, 1);
        if (op === 'category') {
          if (!Object.keys(patch).length || Object.keys(patch).some(key => !['name', 'isActive'].includes(key))) throw new Error('Unsupported category edit.');
          if ('name' in patch) text(patch.name, 1, 120);
          if ('isActive' in patch && typeof patch.isActive !== 'boolean') throw new Error('Invalid category state.');
        }
        if (op !== 'menu') instant(input.expectedUpdatedAt);
        return await db.runTransaction(async tx => {
          await authorize(tx);
          const shopRef = db.doc(shopPath), shopDoc = await tx.get(shopRef);
          if (!shopDoc.exists) throw new HttpsError('not-found', 'Shop not found.');
          const shop = normalize(shopDoc.data()) as Shop; validateShop(shop);
          const ref = op === 'shop' ? shopRef : db.doc(`${shopPath}/${op === 'menu' ? 'menuItems' : 'menuCategories'}/${id(op === 'menu' ? input.itemId : input.categoryId)}`);
          const doc = op === 'shop' ? shopDoc : await tx.get(ref);
          if (!doc.exists) throw new HttpsError('not-found', 'Existing catalog record required.');
          const current = normalize(doc.data()) as Record<string, unknown>;
          if (op === 'shop' && patch.deliveryEnabled === true) {
            const zones = (patch.deliveryZones ?? shop.deliveryZones ?? []) as import('../../src/backend/types.ts').DeliveryZone[];
            if (!shop.fulfillmentOptions.includes('delivery') || !zones.some(zone => zone.isActive)) {
              throw new HttpsError('failed-precondition', 'Configure at least one active delivery zone before enabling delivery.');
            }
          }
          if (op === 'menu') {
            menuEntity(doc.id, current);
            if (current.revision !== input.expectedRevision) conflict();
            if ('categoryId' in patch) {
              const category = await tx.get(db.doc(`${shopPath}/menuCategories/${id(patch.categoryId)}`));
              if (!category.exists) throw new HttpsError('failed-precondition', 'Choose an existing shop category.');
              validateCategory(normalize(category.data()));
            }
          } else { if (op === 'category') validateCategory(current); if (!sameTime(current.updatedAt, input.expectedUpdatedAt)) conflict(); }
          if (op === 'menu') integer((current.revision as number) + 1, 1);
          integer(shop.menuVersion + 1, 1);
          const changed = { ...patch, ...(op === 'menu' ? { revision: (current.revision as number) + 1 } : {}), updatedAt: Timestamp.now() };
          tx.update(ref, changed);
          if (op !== 'shop') tx.update(shopRef, { menuVersion: shop.menuVersion + 1, updatedAt: changed.updatedAt });
          return { id: doc.id, data: normalize({ ...current, ...changed }) };
        });
      }
      throw new HttpsError('invalid-argument', 'Unknown administrator operation.');
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      // Request validation errors remain distinct from transient SDK failures.
      if (!(error as { code?: unknown }).code) throw new HttpsError('invalid-argument', (error as Error).message);
      logOperationalFailure('owner_operation_failed', error);
      throw new HttpsError('unavailable', 'Shop management request failed. Refresh and retry.');
    }
  };
}

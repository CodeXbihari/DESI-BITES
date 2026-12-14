import { HttpsError } from 'firebase-functions/v2/https';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { Order, DeliveryStatus, ShopMembership } from '../../src/backend/types.ts';
import { exact, id, integer, record, text, validateMembership, validateOrder } from '../../src/backend/validation.ts';
import type { QuoteRequest } from './quoteService.ts';
import { logOperationalFailure } from './safeLog.ts';

const DELIVERY_NEXT: Partial<Record<DeliveryStatus, DeliveryStatus>> = {
  assigned: 'accepted', accepted: 'picked_up', picked_up: 'out_for_delivery', out_for_delivery: 'delivered',
};
const DELIVERY_STATES: DeliveryStatus[] = ['assigned', 'accepted', 'picked_up', 'out_for_delivery', 'delivered'];
type UserRecord = { phoneNumber?: string | null; email?: string | null; emailVerified?: boolean; displayName?: string | null };

function time(value: unknown): { seconds: number; nanoseconds: number } {
  const v = value as { seconds?: number; nanoseconds?: number };
  if (!v || !Number.isInteger(v.seconds) || !Number.isInteger(v.nanoseconds)) throw new Error('Invalid server time.');
  return { seconds: v.seconds!, nanoseconds: v.nanoseconds! };
}
function validateStaff(value: unknown): ShopMembership {
  validateMembership(value);
  const member = value as ShopMembership;
  if (member.role !== 'delivery') throw new HttpsError('permission-denied', 'Active delivery staff membership is required.');
  if (!member.active) throw new HttpsError('permission-denied', 'Active delivery staff membership is required.');
  return member;
}
function validateOwner(value: unknown): ShopMembership {
  validateMembership(value);
  const member = value as ShopMembership;
  if (member.role !== 'owner' || !member.active) throw new HttpsError('permission-denied', 'Active shop owner membership is required.');
  return member;
}
export function validateDeliveryTransition(from: DeliveryStatus, to: unknown): DeliveryStatus {
  if (DELIVERY_NEXT[from] !== to) throw new HttpsError('failed-precondition', 'Only the next delivery status is permitted.');
  return to as DeliveryStatus;
}
async function stopPartnerLocations(db: Firestore, shopPath: string, staffUid: string, now: unknown) {
  const matches = await db.collection(`${shopPath}/locationShares`).where('kind', '==', 'delivery')
    .where('ownerUid', '==', staffUid).where('active', '==', true).limit(100).get();
  if (matches.empty) return;
  const batch = db.batch();
  for (const match of matches.docs) batch.update(match.ref, { active: false, latitude: null, longitude: null, accuracyM: null, stoppedAt: now });
  await batch.commit();
}
function snapshot(doc: { id: string; data(): unknown }) { return { id: doc.id, data: doc.data() }; }

export function createStaffHandler(db: Firestore, getUser: (uid: string) => Promise<UserRecord>, now: () => unknown, options: { requirePaidOrders?: boolean } = {}) {
  return async (request: QuoteRequest): Promise<unknown> => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in to access delivery operations.');
    let input: Record<string, unknown>, uid: string, shopId: string, op: string;
    try { input = record(request.data); uid = id(request.auth.uid); shopId = id(input.shopId); text(input.op, 1, 40); op = input.op; }
    catch { throw new HttpsError('invalid-argument', 'Invalid staff request.'); }
    const shopPath = `shops/${shopId}`, memberRef = db.doc(`${shopPath}/members/${uid}`);
    async function role(tx?: Transaction): Promise<ShopMembership> {
      const member = tx ? await tx.get(memberRef) : await memberRef.get();
      if (!member.exists) throw new HttpsError('permission-denied', 'Active shop membership is required.');
      try {
        const value = member.data(); validateMembership(value);
        if ((value as ShopMembership).active !== true) throw new Error('Inactive membership.');
        return value as ShopMembership;
      } catch { throw new HttpsError('permission-denied', 'Active shop membership is required.'); }
    }
    async function owner(tx?: Transaction) {
      try { return validateOwner(await role(tx)); }
      catch (error) { if (error instanceof HttpsError) throw error; throw new HttpsError('permission-denied', 'Active shop owner membership is required.'); }
    }
    try {
      if (op === 'access') {
        exact(input, ['op', 'shopId']);
        const membership = await role();
        if (membership.role !== 'delivery') throw new HttpsError('permission-denied', 'Active delivery staff membership is required.');
        validateStaff(membership);
        return { uid, role: membership.role, displayName: membership.displayName, email: membership.email, phoneNumber: membership.phoneNumber ?? null };
      }
      if (op === 'orders') {
        exact(input, ['op', 'shopId']); validateStaff(await role());
        const docs = await db.collection('orders').where('shopId', '==', shopId).where('delivery.partnerUid', '==', uid).orderBy('createdAt', 'desc').limit(100).get();
        const orders = await Promise.all(docs.docs.map(async doc => {
          const value = snapshot(doc); validateOrder(value.data);
          const customerUid = (value.data as Order).customerUid;
          const profile = await db.doc(`users/${customerUid}`).get();
          let phoneNumber: string | null = null;
          try { phoneNumber = (await getUser(customerUid)).phoneNumber ?? null; } catch { /* Missing phone stays unavailable. */ }
          return { ...value, customer: { displayName: profile.data()?.displayName ?? null, phoneNumber } };
        }));
        validateStaff(await role()); return { orders };
      }
      if (op === 'status') {
        exact(input, ['op', 'shopId', 'orderId', 'expectedVersion', 'status']);
        const orderId = id(input.orderId); integer(input.expectedVersion, 1);
        if (!DELIVERY_STATES.includes(input.status as DeliveryStatus)) throw new HttpsError('invalid-argument', 'Unsupported delivery status.');
        return await db.runTransaction(async tx => {
          validateStaff(await role(tx));
          const ref = db.doc(`orders/${orderId}`), event = ref.collection('deliveryHistory').doc(`version-${(input.expectedVersion as number) + 1}`);
          const locationRef = db.doc(`shops/${shopId}/locationShares/delivery-${orderId}`);
          const [doc, prior, location] = await Promise.all([tx.get(ref), tx.get(event), tx.get(locationRef)]);
          if (!doc.exists) throw new HttpsError('not-found', 'Assigned order is unavailable.');
          const order = doc.data() as Order; validateOrder(order);
          if (options.requirePaidOrders && order.payment.status !== 'paid') throw new HttpsError('failed-precondition', 'Only verified paid orders can enter delivery.');
          const delivery = order.delivery;
          if (order.shopId !== shopId || order.fulfillment !== 'delivery' || !delivery || delivery.partnerUid !== uid) throw new HttpsError('permission-denied', 'This order is not assigned to your account.');
          const expected = input.expectedVersion as number, target = input.status as DeliveryStatus;
          if (prior.exists) {
            const old = prior.data()!;
            if (old.actorUid === uid && old.toStatus === target && old.statusVersion === expected + 1) return { order: snapshot(doc), alreadyApplied: true };
            throw new HttpsError('aborted', 'Order status changed. Refresh before trying again.');
          }
          if (delivery.statusVersion !== expected) throw new HttpsError('aborted', 'Order status changed. Refresh before trying again.');
          validateDeliveryTransition(delivery.status, target);
          if (target === 'delivered' && order.status !== 'food_ready') throw new HttpsError('failed-precondition', 'Only a ready order can be marked delivered.');
          const timestamp = now();
          const next = { partnerUid: uid, status: target, statusVersion: expected + 1 };
          let orderStatus = order.status, orderStatusVersion = order.statusVersion;
          if (target === 'delivered') {
            orderStatus = 'completed'; orderStatusVersion++;
            const statusEvent = ref.collection('statusHistory').doc(`version-${orderStatusVersion}`);
            const priorStatusEvent = await tx.get(statusEvent);
            if (priorStatusEvent.exists) throw new HttpsError('aborted', 'Order status changed. Refresh before trying again.');
            tx.create(statusEvent, { actorUid: uid, fromStatus: order.status, toStatus: 'completed', actorRole: 'delivery', statusVersion: orderStatusVersion, createdAt: timestamp });
          }
          tx.update(ref, { delivery: next, ...(target === 'delivered' ? { status: orderStatus, statusVersion: orderStatusVersion } : {}), updatedAt: timestamp });
          tx.create(event, { actorUid: uid, fromStatus: delivery.status, toStatus: target, statusVersion: expected + 1, createdAt: timestamp });
          if (target === 'delivered' && location.exists && location.data()?.active === true) {
            tx.update(locationRef, { active: false, latitude: null, longitude: null, accuracyM: null, stoppedAt: timestamp });
          }
          return { order: { id: orderId, data: { ...order, delivery: next, status: orderStatus, statusVersion: orderStatusVersion, updatedAt: time(timestamp) } }, alreadyApplied: false };
        });
      }
      if (op === 'team') {
        exact(input, ['op', 'shopId']); await owner();
        const docs = await db.collection(`${shopPath}/members`).where('role', '==', 'delivery').get();
        const members = docs.docs.map(doc => { validateMembership(doc.data()); return { uid: doc.id, data: doc.data() as ShopMembership }; });
        await owner(); return { members };
      }
      if (op === 'upsertStaff') {
        exact(input, ['op', 'shopId', 'staffUid', 'displayName', 'active']);
        const staffUid = id(input.staffUid); text(input.displayName, 2, 80);
        if (typeof input.active !== 'boolean') throw new Error('Invalid staff state.');
        await owner();
        const authUser = await getUser(staffUid);
        if (!authUser.email || authUser.emailVerified !== true) throw new HttpsError('failed-precondition', 'The delivery agent must first create an account and verify their email.');
        const ref = db.doc(`${shopPath}/members/${staffUid}`);
        const member = await db.runTransaction(async tx => {
          const [actorDoc, existing] = await Promise.all([tx.get(memberRef), tx.get(ref)]);
          validateOwner(actorDoc.data());
          if (existing.exists && (existing.data() as { role?: string }).role !== 'delivery') throw new HttpsError('already-exists', 'This account already has a different shop role.');
          const previous = existing.exists ? existing.data() as ShopMembership : null;
          const value: ShopMembership = { role: 'delivery', active: input.active as boolean, grantedBy: uid,
            grantedAt: previous?.grantedAt ?? time(now()), displayName: input.displayName as string, email: authUser.email!.toLowerCase(),
            ...(authUser.phoneNumber ? { phoneNumber: authUser.phoneNumber } : {}) };
          tx.set(ref, value); return value;
        });
        return { uid: staffUid, data: member };
      }
      if (op === 'staffActive') {
        exact(input, ['op', 'shopId', 'staffUid', 'active']);
        const staffUid = id(input.staffUid); if (typeof input.active !== 'boolean') throw new Error('Invalid staff state.');
        const ref = db.doc(`${shopPath}/members/${staffUid}`);
        const result = await db.runTransaction(async tx => {
          validateOwner(await role(tx)); const doc = await tx.get(ref);
          if (!doc.exists) throw new HttpsError('not-found', 'Delivery staff member not found.');
          const member = doc.data() as ShopMembership; validateMembership(member);
          if (member.role !== 'delivery') throw new HttpsError('failed-precondition', 'Only delivery memberships can be changed here.');
          const saved = { ...member, active: input.active as boolean }; tx.update(ref, { active: saved.active }); return { uid: staffUid, data: saved };
        });
        if (!(input.active as boolean)) await stopPartnerLocations(db, shopPath, staffUid, now());
        return result;
      }
      if (op === 'removeStaff') {
        exact(input, ['op', 'shopId', 'staffUid']); const staffUid = id(input.staffUid);
        const ref = db.doc(`${shopPath}/members/${staffUid}`);
        const result = await db.runTransaction(async tx => {
          validateOwner(await role(tx)); const doc = await tx.get(ref);
          if (!doc.exists) throw new HttpsError('not-found', 'Delivery staff member not found.');
          const member = doc.data() as ShopMembership; validateMembership(member);
          if (member.role !== 'delivery') throw new HttpsError('failed-precondition', 'Only delivery memberships can be removed here.');
          tx.delete(ref); return { uid: staffUid, removed: true };
        });
        await stopPartnerLocations(db, shopPath, staffUid, now());
        return result;
      }
      if (op === 'assign') {
        exact(input, ['op', 'shopId', 'orderId', 'staffUid']);
        const orderId = id(input.orderId), staffUid = id(input.staffUid);
        return await db.runTransaction(async tx => {
          validateOwner(await role(tx));
          const orderRef = db.doc(`orders/${orderId}`), staffRef = db.doc(`${shopPath}/members/${staffUid}`);
          const locationRef = db.doc(`${shopPath}/locationShares/delivery-${orderId}`);
          const [orderDoc, staffDoc, locationDoc] = await Promise.all([tx.get(orderRef), tx.get(staffRef), tx.get(locationRef)]);
          if (!orderDoc.exists) throw new HttpsError('not-found', 'Order not found.');
          if (!staffDoc.exists) throw new HttpsError('failed-precondition', 'Choose an active delivery staff member.');
          validateStaff(staffDoc.data());
          const order = orderDoc.data() as Order; validateOrder(order);
          if (order.shopId !== shopId || order.fulfillment !== 'delivery' || order.status !== 'food_ready') throw new HttpsError('failed-precondition', 'Only ready delivery orders can be assigned.');
          if (options.requirePaidOrders && order.payment.status !== 'paid') throw new HttpsError('failed-precondition', 'Only verified paid orders can be assigned.');
          let priorMember = null;
          if (order.delivery && order.delivery.status !== 'delivered') priorMember = await tx.get(db.doc(`${shopPath}/members/${order.delivery.partnerUid}`));
          if (order.delivery && order.delivery.status !== 'delivered' && priorMember?.exists) {
            const old = priorMember.data() as ShopMembership;
            if (old.role === 'delivery' && old.active) throw new HttpsError('failed-precondition', 'This order already has an active delivery assignment.');
          }
          const version = order.delivery ? order.delivery.statusVersion + 1 : 1, timestamp = now();
          const assignment = { partnerUid: staffUid, status: 'assigned' as const, statusVersion: version };
          tx.update(orderRef, { delivery: assignment, updatedAt: timestamp });
          const eventRef = orderRef.collection('deliveryHistory').doc(`version-${version}`);
          tx.create(eventRef, { actorUid: uid, fromStatus: order.delivery?.status ?? null, toStatus: 'assigned', statusVersion: version, createdAt: timestamp });
          if (locationDoc.exists && locationDoc.data()?.active === true) tx.update(locationRef, { active: false, latitude: null, longitude: null, accuracyM: null, stoppedAt: timestamp });
          return { id: orderId, data: { ...order, delivery: assignment, updatedAt: time(timestamp) } };
        });
      }
      throw new HttpsError('invalid-argument', 'Unknown staff operation.');
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      if (!(error as { code?: unknown }).code) throw new HttpsError('invalid-argument', (error as Error).message);
      logOperationalFailure('staff_operation_failed', error);
      throw new HttpsError('unavailable', 'Staff request failed. Refresh and retry.');
    }
  };
}

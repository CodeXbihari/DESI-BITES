import { HttpsError } from 'firebase-functions/v2/https';
import { Timestamp } from 'firebase-admin/firestore';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { DeliveryStatus, Order, ShopMembership } from '../../src/backend/types.ts';
import { exact, id, integer, record, validateMembership, validateOrder, validateShop } from '../../src/backend/validation.ts';
import type { QuoteRequest } from './quoteService.ts';
import { logOperationalFailure } from './safeLog.ts';

export const LOCATION_SESSION_TTL_MS = 90_000;
export const LOCATION_STALE_MS = 45_000;
const PICKUP_ACTIVE = new Set(['placed', 'accepted', 'preparing', 'packed', 'food_ready']);
const DELIVERY_ACTIVE = new Set<DeliveryStatus>(['picked_up', 'out_for_delivery']);
type Kind = 'delivery' | 'pickup';
type Point = { latitude: number; longitude: number; accuracyM: number };

export function validateLocationPoint(value: unknown): Point {
  const point = exact(value, ['latitude', 'longitude', 'accuracyM']);
  if (typeof point.latitude !== 'number' || !Number.isFinite(point.latitude) || point.latitude < -90 || point.latitude > 90
    || typeof point.longitude !== 'number' || !Number.isFinite(point.longitude) || point.longitude < -180 || point.longitude > 180
    || typeof point.accuracyM !== 'number' || !Number.isFinite(point.accuracyM) || point.accuracyM < 0 || point.accuracyM > 5000) {
    throw new Error('Invalid location reading.');
  }
  return point as Point;
}
function validateKind(value: unknown): Kind {
  if (value !== 'delivery' && value !== 'pickup') throw new Error('Invalid location-sharing type.');
  return value;
}
function timestamp(value: unknown): Timestamp {
  const v = record(value); integer(v.seconds); integer(v.nanoseconds);
  if ((v.nanoseconds as number) >= 1_000_000_000) throw new Error('Invalid time.');
  return new Timestamp(v.seconds as number, v.nanoseconds as number);
}
export function validatePickupEstimate(value: unknown, now: Timestamp): Timestamp {
  const at = timestamp(value);
  if (at.toMillis() < now.toMillis() - 5 * 60_000 || at.toMillis() > now.toMillis() + 24 * 60 * 60_000) throw new Error('Choose a collection time within the next 24 hours.');
  return at;
}
function sharePath(shopId: string, kind: Kind, orderId: string) { return `shops/${shopId}/locationShares/${kind}-${orderId}`; }
function stale(updatedAt: Timestamp, now: Timestamp) { return now.toMillis() - updatedAt.toMillis() > LOCATION_STALE_MS; }
function activeOrder(order: Order, kind: Kind) {
  return kind === 'pickup'
    ? order.fulfillment === 'pickup' && PICKUP_ACTIVE.has(order.status) && !['collected', 'cancelled'].includes(order.pickupStatus ?? '')
    : order.fulfillment === 'delivery' && DELIVERY_ACTIVE.has(order.delivery?.status ?? 'assigned');
}
function activeMembership(value: unknown, role: 'owner' | 'delivery'): ShopMembership {
  validateMembership(value);
  const membership = value as ShopMembership;
  if (membership.role !== role || membership.active !== true) throw new HttpsError('permission-denied', 'Active shop membership is required.');
  return membership;
}

export function createLocationHandler(db: Firestore, now: () => Timestamp = () => Timestamp.now(), options: { requirePaidOrders?: boolean } = {}) {
  return async (request: QuoteRequest): Promise<unknown> => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in to access live location.');
    let input: Record<string, unknown>, uid: string, shopId: string, op: string;
    try {
      input = record(request.data); uid = id(request.auth.uid); shopId = id(input.shopId);
      if (typeof input.op !== 'string') throw new Error('Invalid operation.'); op = input.op;
    } catch { throw new HttpsError('invalid-argument', 'Invalid location request.'); }
    const shopPath = `shops/${shopId}`;
    const orderRef = (orderId: string) => db.doc(`orders/${orderId}`);
    const memberRef = (memberUid: string) => db.doc(`${shopPath}/members/${memberUid}`);
    try {
      if (op === 'start') {
        exact(input, ['op', 'shopId', 'orderId', 'kind', 'consent', ...(input.kind === 'pickup' && Object.hasOwn(input, 'estimatedPickupAt') ? ['estimatedPickupAt'] : [])]);
        const kind = validateKind(input.kind), orderId = id(input.orderId);
        if (input.consent !== true) throw new HttpsError('failed-precondition', 'Location sharing requires your explicit consent.');
        const requestedEstimate = kind === 'pickup' && input.estimatedPickupAt ? timestamp(input.estimatedPickupAt) : null;
        const shareRef = db.doc(sharePath(shopId, kind, orderId));
        return await db.runTransaction(async tx => {
          const orderDoc = await tx.get(orderRef(orderId));
          if (!orderDoc.exists) throw new HttpsError('not-found', 'Order not found.');
          const order = orderDoc.data() as Order; validateOrder(order);
          if (order.shopId !== shopId || !activeOrder(order, kind)) throw new HttpsError('failed-precondition', 'Location sharing is available only for an active matching order.');
          if (options.requirePaidOrders && order.payment.status !== 'paid') throw new HttpsError('failed-precondition', 'Location sharing requires a verified paid order.');
          const savedEstimate = kind === 'pickup' && order.estimatedPickupAt ? timestamp(order.estimatedPickupAt) : null;
          if (savedEstimate && requestedEstimate && savedEstimate.toMillis() !== requestedEstimate.toMillis()) throw new HttpsError('failed-precondition', 'Use the collection estimate saved with this order.');
          const estimate = savedEstimate ?? (requestedEstimate ? validatePickupEstimate(requestedEstimate, now()) : null);
          let ownerUid = order.customerUid;
          if (kind === 'delivery') {
            const member = await tx.get(memberRef(uid));
            if (!member.exists) throw new HttpsError('permission-denied', 'Active delivery assignment is required.');
            activeMembership(member.data(), 'delivery');
            if (!order.delivery || order.delivery.partnerUid !== uid) throw new HttpsError('permission-denied', 'This order is not assigned to your account.');
            ownerUid = uid;
          } else if (order.customerUid !== uid) throw new HttpsError('permission-denied', 'Only the customer can share pickup location.');
          const existing = await tx.get(shareRef);
          if (existing.exists && existing.data()?.active === true && (existing.data()?.expiresAt as Timestamp)?.toMillis?.() > now().toMillis()) {
            throw new HttpsError('already-exists', 'Location sharing is already active for this order.');
          }
          const time = now();
          tx.set(shareRef, { shopId, orderId, kind, ownerUid, active: true, consentAt: time,
            estimatedPickupAt: kind === 'pickup' ? (order.estimatedPickupAt ? timestamp(order.estimatedPickupAt) : estimate) : null, latitude: null, longitude: null, accuracyM: null,
            updatedAt: time, expiresAt: Timestamp.fromMillis(time.toMillis() + LOCATION_SESSION_TTL_MS) });
          return { active: true, expiresAt: { seconds: time.seconds + Math.floor(LOCATION_SESSION_TTL_MS / 1000), nanoseconds: time.nanoseconds } };
        });
      }
      if (op === 'update') {
        exact(input, ['op', 'shopId', 'orderId', 'kind', 'point']);
        const kind = validateKind(input.kind), orderId = id(input.orderId), point = validateLocationPoint(input.point);
        const shareRef = db.doc(sharePath(shopId, kind, orderId));
        return await db.runTransaction(async tx => {
          const [orderDoc, shareDoc] = await Promise.all([tx.get(orderRef(orderId)), tx.get(shareRef)]);
          if (!orderDoc.exists || !shareDoc.exists) throw new HttpsError('not-found', 'Active location sharing was not found.');
          const order = orderDoc.data() as Order; validateOrder(order);
          const share = shareDoc.data()!;
          if (options.requirePaidOrders && order.payment.status !== 'paid') throw new HttpsError('failed-precondition', 'Location sharing requires a verified paid order.');
          if (order.shopId !== shopId || !activeOrder(order, kind) || share.active !== true || share.ownerUid !== uid
            || (share.expiresAt as Timestamp).toMillis() <= now().toMillis()) throw new HttpsError('permission-denied', 'Location session is no longer active.');
          if (kind === 'delivery') {
            const member = await tx.get(memberRef(uid));
            if (!member.exists) throw new HttpsError('permission-denied', 'Active delivery assignment is required.');
            activeMembership(member.data(), 'delivery');
            if (order.delivery?.partnerUid !== uid) throw new HttpsError('permission-denied', 'This order is not assigned to your account.');
          } else if (order.customerUid !== uid) throw new HttpsError('permission-denied', 'Only the customer can share pickup location.');
          const time = now();
          tx.update(shareRef, { ...point, updatedAt: time, expiresAt: Timestamp.fromMillis(time.toMillis() + LOCATION_SESSION_TTL_MS) });
          return { active: true, updatedAt: { seconds: time.seconds, nanoseconds: time.nanoseconds } };
        });
      }
      if (op === 'stop') {
        exact(input, ['op', 'shopId', 'orderId', 'kind']);
        const kind = validateKind(input.kind), orderId = id(input.orderId), shareRef = db.doc(sharePath(shopId, kind, orderId));
        return await db.runTransaction(async tx => {
          const share = await tx.get(shareRef);
          if (!share.exists) return { active: false };
          if (share.data()?.ownerUid !== uid) throw new HttpsError('permission-denied', 'Only the person sharing location can stop it.');
          tx.update(shareRef, { active: false, latitude: null, longitude: null, accuracyM: null, stoppedAt: now() });
          return { active: false };
        });
      }
      if (op === 'mine') {
        exact(input, ['op', 'shopId', 'orderId', 'kind']);
        const kind = validateKind(input.kind), orderId = id(input.orderId), orderDoc = await orderRef(orderId).get();
        if (!orderDoc.exists) throw new HttpsError('not-found', 'Order not found.');
        const order = orderDoc.data() as Order; validateOrder(order);
        if (order.shopId !== shopId || !activeOrder(order, kind)) return { active: false, expiresAt: null, updatedAt: null };
        if (options.requirePaidOrders && order.payment.status !== 'paid') return { active: false, expiresAt: null, updatedAt: null };
        if (kind === 'pickup' && order.customerUid !== uid) throw new HttpsError('permission-denied', 'Only the customer can view this pickup session.');
        if (kind === 'delivery') {
          if (order.delivery?.partnerUid !== uid) throw new HttpsError('permission-denied', 'This order is not assigned to your account.');
          const member = await memberRef(uid).get();
          if (!member.exists) return { active: false, expiresAt: null, updatedAt: null };
          try { activeMembership(member.data(), 'delivery'); } catch { return { active: false, expiresAt: null, updatedAt: null }; }
        }
        const shareDoc = await db.doc(sharePath(shopId, kind, orderId)).get(), share = shareDoc.data();
        if (!shareDoc.exists || share?.active !== true || share.ownerUid !== uid || (share.expiresAt as Timestamp).toMillis() <= now().toMillis()) return { active: false, expiresAt: null, updatedAt: null };
        const expiresAt = share.expiresAt as Timestamp, updatedAt = share.updatedAt as Timestamp;
        return { active: true, expiresAt: { seconds: expiresAt.seconds, nanoseconds: expiresAt.nanoseconds }, updatedAt: { seconds: updatedAt.seconds, nanoseconds: updatedAt.nanoseconds } };
      }
      if (op === 'delivery') {
        exact(input, ['op', 'shopId', 'orderId']);
        const orderId = id(input.orderId), orderDoc = await orderRef(orderId).get();
        if (!orderDoc.exists) throw new HttpsError('not-found', 'Order not found.');
        const order = orderDoc.data() as Order; validateOrder(order);
        if (order.shopId !== shopId || order.fulfillment !== 'delivery' || order.customerUid !== uid) throw new HttpsError('not-found', 'Delivery location is not available.');
        if (options.requirePaidOrders && order.payment.status !== 'paid') throw new HttpsError('not-found', 'Delivery location is not available.');
        const shopDoc = await db.doc(shopPath).get();
        if (!shopDoc.exists) throw new HttpsError('not-found', 'Shop location is unavailable.');
        const shop = shopDoc.data()!; validateShop(shop);
        const empty = { location: null, shopLocation: shop.shopLocation ?? null, deliveryStatus: order.delivery?.status ?? null };
        if (!activeOrder(order, 'delivery') || !order.delivery) return empty;
        const memberDoc = await memberRef(order.delivery.partnerUid).get();
        if (!memberDoc.exists) return empty;
        try { activeMembership(memberDoc.data(), 'delivery'); } catch { return empty; }
        const shareRef = db.doc(sharePath(shopId, 'delivery', orderId)), shareDoc = await shareRef.get(), share = shareDoc.data();
        if (!shareDoc.exists || share?.active !== true || share.ownerUid !== order.delivery.partnerUid || (share.expiresAt as Timestamp).toMillis() <= now().toMillis()) return empty;
        const updatedAt = share.updatedAt as Timestamp;
        return { location: share.latitude == null || share.longitude == null ? null : { latitude: share.latitude, longitude: share.longitude, accuracyM: share.accuracyM,
          updatedAt: { seconds: updatedAt.seconds, nanoseconds: updatedAt.nanoseconds }, stale: stale(updatedAt, now()) },
          shopLocation: shop.shopLocation ?? null, deliveryStatus: order.delivery.status };
      }
      if (op === 'list') {
        exact(input, ['op', 'shopId', 'kind']);
        const kind = validateKind(input.kind), ownerDoc = await memberRef(uid).get();
        if (!ownerDoc.exists) throw new HttpsError('permission-denied', 'Active shop owner membership is required.');
        activeMembership(ownerDoc.data(), 'owner');
        const activeStates = kind === 'pickup' ? [...PICKUP_ACTIVE] : [...DELIVERY_ACTIVE];
        const orders = await db.collection('orders').where('shopId', '==', shopId).where('fulfillment', '==', kind)
          .where(kind === 'pickup' ? 'status' : 'delivery.status', 'in', activeStates).limit(100).get();
        const values = await Promise.all(orders.docs.map(async orderDoc => {
          const order = orderDoc.data() as Order; validateOrder(order);
          if (order.shopId !== shopId || !activeOrder(order, kind) || (kind === 'pickup' && ['collected', 'cancelled'].includes(order.pickupStatus ?? ''))) return null;
          if (options.requirePaidOrders && order.payment.status !== 'paid') return null;
          const orderId = id(orderDoc.id), ref = db.doc(sharePath(shopId, kind, orderId)), shareDoc = await ref.get(), share = shareDoc.data();
          let location: { latitude: number; longitude: number; accuracyM: number; stale: boolean } | null = null;
          let updatedAt: { seconds: number; nanoseconds: number } | null = null;
          let isStale = false, sharing = false;
          const expectedOwner = kind === 'pickup' ? order.customerUid : order.delivery?.partnerUid;
          if (shareDoc.exists && share?.active === true && expectedOwner && share.ownerUid === expectedOwner) {
            if ((share.expiresAt as Timestamp).toMillis() <= now().toMillis()) {
              await db.runTransaction(async tx => {
                const current = await tx.get(ref);
                if (current.exists && current.data()?.active === true && (current.data()?.expiresAt as Timestamp).toMillis() <= now().toMillis()) {
                  tx.update(ref, { active: false, latitude: null, longitude: null, accuracyM: null, expiredAt: now() });
                }
              });
            } else {
              sharing = true;
              const stamp = share.updatedAt as Timestamp; isStale = stale(stamp, now());
              updatedAt = { seconds: stamp.seconds, nanoseconds: stamp.nanoseconds };
              if (share.latitude != null && share.longitude != null) location = { latitude: share.latitude, longitude: share.longitude, accuracyM: share.accuracyM, stale: isStale };
            }
          }
          return { orderId, kind, status: order.status, deliveryStatus: order.delivery?.status ?? null, pickupStatus: order.pickupStatus ?? 'awaiting_collection',
            destination: kind === 'delivery' ? order.addressSnapshot : null,
            estimatedPickupAt: (share?.estimatedPickupAt as Timestamp | undefined) || order.estimatedPickupAt
              ? { seconds: ((share?.estimatedPickupAt as Timestamp | undefined) ?? (order.estimatedPickupAt as Timestamp)).seconds, nanoseconds: ((share?.estimatedPickupAt as Timestamp | undefined) ?? (order.estimatedPickupAt as Timestamp)).nanoseconds } : null,
            location, updatedAt, stale: isStale, active: sharing };
        }));
        return { shares: values.filter(Boolean) };
      }
      throw new HttpsError('invalid-argument', 'Unknown location operation.');
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      if (!(error as { code?: unknown }).code) throw new HttpsError('invalid-argument', (error as Error).message);
      logOperationalFailure('location_operation_failed', error);
      throw new HttpsError('unavailable', 'Location request failed. Retry.');
    }
  };
}

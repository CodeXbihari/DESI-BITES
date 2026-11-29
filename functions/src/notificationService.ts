import { createHash } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';

export type NotificationPreferences = { customerOrderUpdates: boolean; staffDeliveryAssignments: boolean };
export type NotificationEventType = 'order_accepted' | 'order_rejected' | 'order_preparing' | 'order_progress' | 'ready_for_pickup' | 'delivery_assigned' | 'delivery_progress' | 'order_completed' | 'order_cancelled' | 'assignment_changed';
export type NotificationEvent = { id: string; recipientUid: string; audience: 'customer' | 'staff'; type: NotificationEventType; orderId: string; shopId: string; statusVersion?: number; deliveryVersion?: number };

const textId = (value: unknown, label: string) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new HttpsError('invalid-argument', `Invalid ${label}.`);
  return value;
};
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export type NotificationRateLimitPolicy = { limit: number; windowMs: number; cooldownMs: number };
export const NOTIFICATION_RATE_LIMITS: Readonly<Record<'register' | 'preferences', NotificationRateLimitPolicy>> = Object.freeze({
  // Allows normal multi-device setup and token refreshes while bounding abusive loops.
  register: Object.freeze({ limit: 20, windowMs: 60 * 60_000, cooldownMs: 3_000 }),
  // Allows ordinary preference toggling while suppressing rapid scripted changes.
  preferences: Object.freeze({ limit: 30, windowMs: 60 * 60_000, cooldownMs: 1_000 }),
});

type RateState = { windowStartedAtMs: number; count: number; lastRequestAtMs: number };
function nextRateState(previous: unknown, now: number, policy: NotificationRateLimitPolicy, label: string): RateState {
  const current = previous && typeof previous === 'object' ? previous as Partial<RateState> : null;
  let windowStartedAtMs = now, count = 0;
  if (previous != null && (!current || !Number.isSafeInteger(current.windowStartedAtMs)
    || !Number.isSafeInteger(current.count) || !Number.isSafeInteger(current.lastRequestAtMs)
    || current.count! < 1 || current.count! > policy.limit)) {
    throw new HttpsError('internal', 'Notification safety limits are temporarily unavailable. Retry later.');
  }
  if (current && Number.isSafeInteger(current.windowStartedAtMs) && Number.isSafeInteger(current.count)
    && Number.isSafeInteger(current.lastRequestAtMs)) {
    if (now < current.lastRequestAtMs! + policy.cooldownMs) {
      throw new HttpsError('resource-exhausted', `Please wait before ${label} again.`);
    }
    if (now < current.windowStartedAtMs! + policy.windowMs) {
      windowStartedAtMs = current.windowStartedAtMs!; count = current.count!;
    }
  }
  if (count >= policy.limit) throw new HttpsError('resource-exhausted', `Too many ${label} requests. Try again later.`);
  return { windowStartedAtMs, count: count + 1, lastRequestAtMs: now };
}

export function notificationTokenId(token: string): string { return sha256(token); }

export function parseNotificationPreferences(value: unknown): NotificationPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpsError('invalid-argument', 'Invalid notification preferences.');
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some(key => !['customerOrderUpdates', 'staffDeliveryAssignments'].includes(key))
    || typeof v.customerOrderUpdates !== 'boolean' || typeof v.staffDeliveryAssignments !== 'boolean') {
    throw new HttpsError('invalid-argument', 'Invalid notification preferences.');
  }
  return { customerOrderUpdates: v.customerOrderUpdates, staffDeliveryAssignments: v.staffDeliveryAssignments };
}

export function createNotificationHandler(db: any, timestamp: () => unknown = () => new Date(), options: {
  nowMs?: () => number;
  rateLimits?: Partial<Record<'register' | 'preferences', NotificationRateLimitPolicy>>;
} = {}) {
  const nowMs = options.nowMs ?? Date.now;
  const rateLimits = { ...NOTIFICATION_RATE_LIMITS, ...options.rateLimits };
  return async (request: any) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in to manage notifications.');
    const data = request.data ?? {};
    if (data.op === 'register') {
      if (Object.keys(data).some(key => !['op', 'token', 'platform'].includes(key))) throw new HttpsError('invalid-argument', 'Invalid device registration.');
      if (typeof data.token !== 'string' || data.token.length < 20 || data.token.length > 4096 || /\s/.test(data.token)) throw new HttpsError('invalid-argument', 'Invalid device token.');
      if (!['android', 'ios', 'web'].includes(data.platform)) throw new HttpsError('invalid-argument', 'Unsupported device platform.');
      const id = notificationTokenId(data.token), ref = db.doc(`notificationTokens/${id}`);
      await db.runTransaction(async (tx: any) => {
        const rateRef = db.doc(`users/${uid}/notificationRateLimits/register`);
        const [rateSnap, tokenSnap] = await Promise.all([tx.get(rateRef), tx.get(ref)]);
        if (tokenSnap.exists && tokenSnap.data().uid !== uid) throw new HttpsError('permission-denied', 'This device is registered to another account. Sign out from that account first.');
        // Login/startup may register the same stable FCM token more than once.
        // Keep this idempotent so the abuse limit cannot interrupt normal login.
        if (tokenSnap.exists) return;
        const state = nextRateState(rateSnap.exists ? rateSnap.data() : null, nowMs(), rateLimits.register, 'device registration');
        tx.set(rateRef, { ...state, updatedAt: timestamp() });
        tx.set(ref, { uid, token: data.token, platform: data.platform, updatedAt: timestamp() });
      });
      return { registered: true };
    }
    if (data.op === 'unregister') {
      if (Object.keys(data).some(key => !['op', 'token'].includes(key))) throw new HttpsError('invalid-argument', 'Invalid device removal.');
      if (typeof data.token !== 'string' || data.token.length < 20 || data.token.length > 4096) throw new HttpsError('invalid-argument', 'Invalid device token.');
      const ref = db.doc(`notificationTokens/${notificationTokenId(data.token)}`);
      await db.runTransaction(async (tx: any) => { const snap = await tx.get(ref); if (snap.exists && snap.data().uid === uid) tx.delete(ref); });
      return { unregistered: true };
    }
    if (data.op === 'preferences') {
      if (Object.keys(data).some(key => !['op', 'preferences'].includes(key))) throw new HttpsError('invalid-argument', 'Invalid preferences request.');
      const preferences = parseNotificationPreferences(data.preferences);
      const preferenceRef = db.doc(`users/${uid}/notificationPreferences/current`);
      await db.runTransaction(async (tx: any) => {
        const rateRef = db.doc(`users/${uid}/notificationRateLimits/preferences`);
        const [currentSnap, rateSnap] = await Promise.all([tx.get(preferenceRef), tx.get(rateRef)]);
        const previous = currentSnap.exists ? parseNotificationPreferences(currentSnap.data().preferences) : { customerOrderUpdates: false, staffDeliveryAssignments: false };
        if (previous.customerOrderUpdates === preferences.customerOrderUpdates && previous.staffDeliveryAssignments === preferences.staffDeliveryAssignments) return;
        const state = nextRateState(rateSnap.exists ? rateSnap.data() : null, nowMs(), rateLimits.preferences, 'notification preference changes');
        const updatedAt = timestamp();
        tx.set(rateRef, { ...state, updatedAt });
        tx.set(preferenceRef, { preferences, updatedAt }, { merge: false });
      });
      return { preferences };
    }
    if (data.op === 'getPreferences') {
      if (Object.keys(data).some(key => key !== 'op')) throw new HttpsError('invalid-argument', 'Invalid preferences request.');
      const snap = await db.doc(`users/${uid}/notificationPreferences/current`).get();
      return { preferences: snap.exists ? parseNotificationPreferences(snap.data().preferences) : { customerOrderUpdates: false, staffDeliveryAssignments: false } };
    }
    throw new HttpsError('invalid-argument', 'Unsupported notification operation.');
  };
}

export function deriveOrderNotificationEvents(orderId: string, before: Record<string, any> | null, after: Record<string, any> | null): NotificationEvent[] {
  if (!after || !before || before.status === after.status && before.delivery?.status === after.delivery?.status && before.delivery?.partnerUid === after.delivery?.partnerUid) return [];
  const result: NotificationEvent[] = [];
  const emit = (audience: NotificationEvent['audience'], recipientUid: string | undefined, type: NotificationEventType, suffix: string, versions: Pick<NotificationEvent, 'statusVersion' | 'deliveryVersion'> = {}) => {
    if (!recipientUid || !after.shopId) return;
    result.push({ id: sha256(`order:${orderId}:${suffix}:${audience}:${recipientUid}`), recipientUid, audience, type, orderId, shopId: after.shopId, ...versions });
  };
  const statusMap: Record<string, NotificationEventType> = {
    accepted: 'order_accepted', rejected: 'order_rejected', preparing: 'order_preparing', packed: 'order_progress', completed: 'order_completed', cancelled: 'order_cancelled',
  };
  if (before.status !== after.status) {
    let type = statusMap[after.status];
    if (after.status === 'food_ready') type = after.fulfillment === 'pickup' ? 'ready_for_pickup' : 'delivery_progress';
    if (type) emit('customer', after.customerUid, type, `status-${after.statusVersion ?? after.status}`, { statusVersion: after.statusVersion });
  }
  const prev = before.delivery, next = after.delivery;
  if (after.fulfillment === 'delivery' && prev?.partnerUid !== next?.partnerUid) {
    if (prev?.partnerUid) emit('staff', prev.partnerUid, 'assignment_changed', `assignment-${next?.statusVersion ?? after.delivery?.statusVersion ?? after.statusVersion ?? 'revoked'}`, { deliveryVersion: next?.statusVersion ?? after.delivery?.statusVersion });
    if (next?.partnerUid && next.status !== 'cancelled') {
      emit('staff', next.partnerUid, 'delivery_assigned', `assignment-${next.statusVersion ?? 'assigned'}`, { deliveryVersion: next.statusVersion });
      emit('customer', after.customerUid, 'delivery_assigned', `assignment-${next.statusVersion ?? 'assigned'}`, { deliveryVersion: next.statusVersion });
    }
  } else if (after.fulfillment === 'delivery' && prev?.status !== next?.status && next?.status) {
    const type = next.status === 'cancelled' ? 'order_cancelled'
      : next.status === 'delivered' ? 'order_completed' : 'delivery_progress';
    const alreadyCoveredByOrderStatus = before.status !== after.status
      && (after.status === 'cancelled' && next.status === 'cancelled' || after.status === 'completed' && next.status === 'delivered');
    if (!alreadyCoveredByOrderStatus) {
      emit('customer', after.customerUid, type, `delivery-${next.statusVersion ?? next.status}`, { deliveryVersion: next.statusVersion });
    }
    if (next.status === 'cancelled') emit('staff', next.partnerUid, 'assignment_changed', `delivery-${next.statusVersion}`, { deliveryVersion: next.statusVersion });
  }
  return result;
}

export const notificationCopy: Record<NotificationEventType, { title: string; body: string }> = {
  order_accepted: { title: 'Order update', body: 'Your order has been accepted.' },
  order_rejected: { title: 'Order update', body: 'The shop could not accept your order.' },
  order_preparing: { title: 'Order update', body: 'The kitchen has started preparing your order.' },
  order_progress: { title: 'Order update', body: 'Your order has moved to the next preparation step.' },
  ready_for_pickup: { title: 'Order ready', body: 'Your order is ready for pickup.' },
  delivery_assigned: { title: 'Delivery update', body: 'A delivery partner has been assigned to your order.' },
  delivery_progress: { title: 'Delivery update', body: 'There is a new update on your delivery.' },
  order_completed: { title: 'Order complete', body: 'Your order has been completed.' },
  order_cancelled: { title: 'Order update', body: 'Your order or delivery has been cancelled.' },
  assignment_changed: { title: 'Delivery assignment update', body: 'A delivery assignment has changed.' },
};

export function createNotificationDispatcher(db: any, messaging: { send(message: any): Promise<unknown> }, options: { emulator?: boolean; now?: () => number } = {}) {
  const now = options.now ?? Date.now;
  return async (event: NotificationEvent) => {
    if (options.emulator) return { status: 'suppressed' as const, sent: 0 };
    if (!event || !event.id || !event.recipientUid || !event.orderId || !event.shopId || !notificationCopy[event.type]) return { status: 'invalid' as const, sent: 0 };
    const orderSnap = await db.doc(`orders/${event.orderId}`).get();
    if (!orderSnap.exists) return { status: 'stale' as const, sent: 0 };
    const order = orderSnap.data();
    if (order.shopId !== event.shopId) return { status: 'stale' as const, sent: 0 };
    let preferenceKey: keyof NotificationPreferences;
    if (event.audience === 'customer') {
      if (order.customerUid !== event.recipientUid) return { status: 'unauthorized' as const, sent: 0 };
      if (event.type === 'delivery_assigned') {
        if (order.fulfillment !== 'delivery' || !order.delivery?.partnerUid) return { status: 'unauthorized' as const, sent: 0 };
        const assignedMember = await db.doc(`shops/${event.shopId}/members/${order.delivery.partnerUid}`).get();
        if (!assignedMember.exists || assignedMember.data().role !== 'delivery' || assignedMember.data().active !== true) return { status: 'unauthorized' as const, sent: 0 };
      }
      preferenceKey = 'customerOrderUpdates';
    } else {
      if (order.fulfillment !== 'delivery') return { status: 'unauthorized' as const, sent: 0 };
      const member = await db.doc(`shops/${event.shopId}/members/${event.recipientUid}`).get();
      if (!member.exists || member.data().role !== 'delivery' || member.data().active !== true) return { status: 'unauthorized' as const, sent: 0 };
      // An assignment notification is sent only to the currently assigned driver;
      // a change/revocation can be sent to a still-active member who held it before.
      const wasPreviousPartner = event.type === 'assignment_changed';
      if (!wasPreviousPartner && order.delivery?.partnerUid !== event.recipientUid) return { status: 'stale' as const, sent: 0 };
      if (wasPreviousPartner && order.delivery?.partnerUid === event.recipientUid && order.delivery?.status !== 'cancelled') return { status: 'stale' as const, sent: 0 };
      preferenceKey = 'staffDeliveryAssignments';
    }
    const prefSnap = await db.doc(`users/${event.recipientUid}/notificationPreferences/current`).get();
    const prefs = prefSnap.exists ? parseNotificationPreferences(prefSnap.data().preferences) : { customerOrderUpdates: false, staffDeliveryAssignments: false };
    if (!prefs[preferenceKey]) return { status: 'opted-out' as const, sent: 0 };
    const tokenSnap = await db.collection('notificationTokens').where('uid', '==', event.recipientUid).limit(100).get();
    const copy = notificationCopy[event.type];
    let sent = 0;
    for (const tokenDoc of tokenSnap.docs) {
      const token = tokenDoc.data();
      if (typeof token.token !== 'string' || token.uid !== event.recipientUid) continue;
      const receiptRef = db.doc(`notificationOutbox/${event.id}/deliveries/${tokenDoc.id}`);
      const claimed = await db.runTransaction(async (tx: any) => {
        const receipt = await tx.get(receiptRef);
        const current = receipt.exists ? receipt.data() : null;
        const leaseUntil = current?.leaseUntil?.toMillis?.() ?? 0;
        if (current?.status === 'sent' || current?.status === 'sending' && leaseUntil > now()) return false;
        tx.set(receiptRef, { uid: event.recipientUid, status: 'sending', leaseUntil: new Date(now() + 120_000), updatedAt: new Date(now()), expiresAt: new Date(now() + 90 * 24 * 60 * 60 * 1000) });
        return true;
      });
      if (!claimed) continue;
      try {
        await messaging.send({ token: token.token, notification: copy, data: { eventId: event.id, eventType: event.type, audience: event.audience, orderId: event.orderId }, android: { priority: 'high', notification: { channelId: 'order_updates' } }, apns: { payload: { aps: { sound: 'default' } } } });
        await receiptRef.set({ uid: event.recipientUid, status: 'sent', updatedAt: new Date(now()) }, { merge: true });
        sent += 1;
      } catch (error) {
        const code = (error as { code?: string })?.code;
        if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
          await db.runTransaction(async (tx: any) => {
            const current = await tx.get(tokenDoc.ref);
            if (current.exists && current.data().uid === event.recipientUid) tx.delete(tokenDoc.ref);
          });
          await receiptRef.set({ uid: event.recipientUid, status: 'invalid-token', updatedAt: new Date(now()) }, { merge: true });
          continue;
        }
        await receiptRef.set({ uid: event.recipientUid, status: 'failed', updatedAt: new Date(now()) }, { merge: true });
        throw error;
      }
    }
    return { status: 'sent' as const, sent };
  };
}

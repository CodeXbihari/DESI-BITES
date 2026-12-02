import { createHash } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { Timestamp } from 'firebase-admin/firestore';
import { id, integer, record } from '../../../src/backend/validation.ts';
import type { PaymentGateway, VerifiedPayment, VerifiedWebhook } from './gateway.ts';

const nowTimestamp = () => Timestamp.now();
export const paymentIntentIdFor = (uid: string, quoteId: string) => createHash('sha256').update(uid).update('\0').update(quoteId).digest('hex');
function requireUser(request: any): string { if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in before paying.'); return id(request.auth.uid); }
function exact(value: unknown, keys: string[]) { const data = record(value); if (Object.keys(data).length !== keys.length || keys.some(key => !Object.hasOwn(data, key))) throw new HttpsError('invalid-argument', 'Invalid payment request.'); return data; }
function safeCheckoutData(value: unknown): Record<string, string | number | boolean> {
  const data = record(value), keys = Object.keys(data);
  if (!keys.length || keys.length > 32) throw new HttpsError('unavailable', 'The provider returned invalid checkout information.');
  const clean: Record<string, string | number | boolean> = {};
  for (const key of keys) {
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(key) || /secret|private|webhook|authorization|credential|access.?token/i.test(key)) {
      throw new HttpsError('unavailable', 'The provider returned unsafe checkout information.');
    }
    const item = data[key];
    if (typeof item === 'string' && item.length <= 2048 || typeof item === 'boolean'
      || typeof item === 'number' && Number.isFinite(item)) clean[key] = item as string | number | boolean;
    else throw new HttpsError('unavailable', 'The provider returned invalid checkout information.');
  }
  return clean;
}

function verifyAgainstIntent(value: VerifiedPayment, intent: Record<string, any>) {
  if (value.providerOrderId !== intent.providerOrderId || value.amountPaise !== intent.amountPaise || value.currency !== intent.currency) {
    throw new HttpsError('failed-precondition', 'Payment details do not match the server-created payment order.');
  }
}

async function settle(db: Firestore, intentId: string, state: VerifiedPayment['state'], providerPaymentId: string, eventId?: string) {
  const intentRef = db.doc(`paymentIntents/${intentId}`), eventRef = eventId ? db.doc(`paymentWebhookEvents/${eventId}`) : null;
  return db.runTransaction(async tx => {
    const [intentSnap, eventSnap] = await Promise.all([tx.get(intentRef), eventRef ? tx.get(eventRef) : Promise.resolve(null)]);
    if (!intentSnap.exists) throw new HttpsError('not-found', 'Payment order is not available.');
    if (eventSnap?.exists) return { alreadyApplied: true, state: intentSnap.data()?.status };
    const intent = intentSnap.data()!;
    if (intent.status === 'refunded' || intent.status === 'paid' && state !== 'refunded') {
      if (intent.status === 'paid' && state === 'paid' && intent.providerPaymentId !== providerPaymentId) {
        const duplicateId = createHash('sha256').update(intentId).update('\0').update(providerPaymentId).digest('hex');
        const duplicateRef = db.doc(`paymentDuplicateCaptures/${duplicateId}`), duplicate = await tx.get(duplicateRef);
        if (!duplicate.exists) tx.create(duplicateRef, { intentId, providerPaymentId, amountPaise: intent.amountPaise, currency: intent.currency, observedAt: nowTimestamp(), actionRequired: true });
      }
      if (eventRef) tx.create(eventRef, { intentId, receivedAt: nowTimestamp(), state: 'ignored' });
      return { alreadyApplied: true, state: intent.status };
    }
    if (intent.status === 'failed' && state === 'pending') {
      if (eventRef) tx.create(eventRef, { intentId, receivedAt: nowTimestamp(), state: 'ignored' });
      return { alreadyApplied: true, state: intent.status };
    }
    if (state === 'paid') {
      tx.update(intentRef, { status: 'paid', providerPaymentId, verifiedAt: nowTimestamp(), updatedAt: nowTimestamp() });
      if (intent.orderId) tx.update(db.doc(`orders/${intent.orderId}`), { 'payment.status': 'paid', updatedAt: nowTimestamp() });
    } else if (state === 'failed') {
      tx.update(intentRef, { status: 'failed', providerPaymentId, updatedAt: nowTimestamp() });
      if (intent.orderId) tx.update(db.doc(`orders/${intent.orderId}`), { 'payment.status': 'failed', updatedAt: nowTimestamp() });
    } else if (state === 'refunded') {
      tx.update(intentRef, { status: 'refunded', providerPaymentId, refundedAt: nowTimestamp(), updatedAt: nowTimestamp() });
      if (intent.orderId) tx.update(db.doc(`orders/${intent.orderId}`), { 'payment.status': 'refunded', updatedAt: nowTimestamp() });
    } else {
      tx.update(intentRef, { status: 'pending', providerPaymentId, updatedAt: nowTimestamp() });
    }
    if (eventRef) tx.create(eventRef, { intentId, receivedAt: nowTimestamp(), state });
    return { alreadyApplied: false, state };
  });
}

export function createPaymentIntentHandler(db: Firestore, gateway: PaymentGateway) {
  return async (request: any) => {
    const uid = requireUser(request), data = exact(request.data, ['quoteId']), quoteId = id(data.quoteId);
    const intentId = paymentIntentIdFor(uid, quoteId), intentRef = db.doc(`paymentIntents/${intentId}`), quoteRef = db.doc(`customerQuotes/${quoteId}`);
    const quoteSnap = await quoteRef.get();
    if (!quoteSnap.exists || quoteSnap.data()?.customerUid !== uid) throw new HttpsError('not-found', 'Quote is not available.');
    const quote = quoteSnap.data()!, order = quote.order;
    const expiresAt = quote.expiresAt?.toMillis?.();
    if (!expiresAt || !order || order.customerUid !== uid || order.currency !== 'INR') throw new HttpsError('failed-precondition', 'Request a fresh quote before payment.');
    integer(order.totalPaise, 1);
    const reservation = await db.runTransaction(async tx => {
      const [intent, currentQuote] = await Promise.all([tx.get(intentRef), tx.get(quoteRef)]);
      if (intent.exists) {
        const saved = intent.data()!;
        if (saved.customerUid !== uid || saved.quoteId !== quoteId || saved.amountPaise !== order.totalPaise) throw new HttpsError('already-exists', 'A payment request already exists for this quote.');
        return saved;
      }
      if (!currentQuote.exists || currentQuote.data()?.consumedOrderId || expiresAt <= Date.now()) throw new HttpsError('failed-precondition', 'Request a fresh quote before payment.');
      const timestamp = nowTimestamp();
      const value = { customerUid: uid, quoteId, shopId: order.shopId, amountPaise: order.totalPaise, currency: 'INR', providerId: gateway.providerId,
        providerOrderId: null, providerPaymentId: null, checkoutData: null, status: 'creating', orderId: null,
        refundedAmountPaise: 0, reservedRefundAmountPaise: 0, createdAt: timestamp, updatedAt: timestamp };
      tx.create(intentRef, value); return value;
    });
    if (reservation.status === 'refunded') throw new HttpsError('failed-precondition', 'This payment has already been refunded. Request a new quote before paying again.');
    if (reservation.providerOrderId && reservation.checkoutData) return { intentId, providerId: gateway.providerId, amountPaise: reservation.amountPaise, currency: reservation.currency, status: reservation.status, checkoutData: safeCheckoutData(reservation.checkoutData) };
    const checkout = await gateway.createOrder({ amountPaise: reservation.amountPaise, currency: 'INR', receipt: intentId, idempotencyKey: intentId });
    id(checkout.providerOrderId);
    const checkoutData = safeCheckoutData(checkout.checkoutData);
    await intentRef.update({ providerId: gateway.providerId, providerOrderId: checkout.providerOrderId, checkoutData, status: 'pending', updatedAt: nowTimestamp() });
    return { intentId, providerId: gateway.providerId, amountPaise: reservation.amountPaise, currency: 'INR', status: 'pending', checkoutData };
  };
}

export function createVerifyPaymentHandler(db: Firestore, gateway: PaymentGateway) {
  return async (request: any) => {
    const uid = requireUser(request), data = exact(request.data, ['intentId', 'providerPaymentId', 'providerSignature']);
    const intentId = id(data.intentId), providerPaymentId = id(data.providerPaymentId);
    if (typeof data.providerSignature !== 'string' || data.providerSignature.length < 8 || data.providerSignature.length > 2048) throw new HttpsError('invalid-argument', 'Invalid payment verification data.');
    const ref = db.doc(`paymentIntents/${intentId}`), snap = await ref.get();
    if (!snap.exists || snap.data()?.customerUid !== uid) throw new HttpsError('not-found', 'Payment order is not available.');
    const intent = snap.data()!;
    if (intent.providerId !== gateway.providerId || typeof intent.providerOrderId !== 'string') throw new HttpsError('failed-precondition', 'Payment provider order is not ready.');
    const result = await gateway.verifyClientResult({ providerOrderId: intent.providerOrderId, providerPaymentId, providerSignature: data.providerSignature });
    verifyAgainstIntent(result, intent);
    const settled = await settle(db, intentId, result.state, result.providerPaymentId);
    return { intentId, status: settled.state, verified: result.state === 'paid' };
  };
}

export async function processVerifiedPaymentWebhook(db: Firestore, gateway: PaymentGateway, input: { rawBody: Uint8Array; headers: Record<string, string | string[] | undefined> }): Promise<{ accepted: true; duplicate: boolean }> {
  const event: VerifiedWebhook = await gateway.verifyWebhook(input);
  id(event.eventId); id(event.providerPaymentId); integer(event.amountPaise, 1);
  const query = await db.collection('paymentIntents').where('providerOrderId', '==', event.providerOrderId).limit(2).get();
  if (query.size !== 1) throw new HttpsError('not-found', 'Payment order is not available.');
  const intent = query.docs[0].data(); verifyAgainstIntent(event, intent);
  const eventDocId = createHash('sha256').update(gateway.providerId).update('\0').update(event.eventId).digest('hex');
  if (event.providerRefundId && event.refundAmountPaise) {
    const refundQuery = await db.collection('paymentRefunds').where('providerRefundId', '==', event.providerRefundId).limit(2).get();
    if (refundQuery.size !== 1 || refundQuery.docs[0].data()?.intentId !== query.docs[0].id
      || refundQuery.docs[0].data()?.amountPaise !== event.refundAmountPaise) {
      throw new HttpsError('unavailable', 'Refund record is not ready for webhook reconciliation.');
    }
    const intentRef = db.doc(`paymentIntents/${query.docs[0].id}`), refundRef = refundQuery.docs[0].ref, eventRef = db.doc(`paymentWebhookEvents/${eventDocId}`);
    const applied = await db.runTransaction(async tx => {
      const [current, refund, savedEvent] = await Promise.all([tx.get(intentRef), tx.get(refundRef), tx.get(eventRef)]);
      if (!current.exists || !refund.exists) throw new HttpsError('unavailable', 'Refund reconciliation records are unavailable.');
      if (savedEvent.exists) return true;
      const payment = current.data()!, refundData = refund.data()!;
      if (refundData.intentId !== query.docs[0].id || refundData.amountPaise !== event.refundAmountPaise) throw new HttpsError('failed-precondition', 'Refund webhook does not match the recorded refund.');
      if (refundData.status !== 'processed') {
        const refunded = (payment.refundedAmountPaise ?? 0) + (refundData.amountPaise as number);
        if (refunded > payment.amountPaise) throw new HttpsError('failed-precondition', 'Refund total exceeds captured payment.');
        const remainingReserved = Math.max(0, (payment.reservedRefundAmountPaise ?? 0) - (refundData.amountPaise as number));
        const fullyRefunded = refunded === payment.amountPaise;
        tx.update(refundRef, { status: 'processed', processedAt: nowTimestamp(), updatedAt: nowTimestamp() });
        tx.update(intentRef, { refundedAmountPaise: refunded, reservedRefundAmountPaise: remainingReserved,
          status: fullyRefunded ? 'refunded' : 'paid', ...(fullyRefunded ? { refundedAt: nowTimestamp() } : {}), updatedAt: nowTimestamp() });
        if (fullyRefunded && payment.orderId) tx.update(db.doc(`orders/${payment.orderId}`), { 'payment.status': 'refunded', updatedAt: nowTimestamp() });
      }
      tx.create(eventRef, { intentId: query.docs[0].id, receivedAt: nowTimestamp(), state: 'refund_processed' });
      return false;
    });
    return { accepted: true, duplicate: applied };
  }
  const result = await settle(db, query.docs[0].id, event.state, event.providerPaymentId, eventDocId);
  return { accepted: true, duplicate: result.alreadyApplied };
}

export async function reconcilePayment(db: Firestore, gateway: PaymentGateway, intentId: string) {
  const ref = db.doc(`paymentIntents/${id(intentId)}`), snap = await ref.get();
  if (!snap.exists || snap.data()?.providerId !== gateway.providerId || !snap.data()?.providerOrderId) throw new HttpsError('not-found', 'Payment reference is unavailable.');
  const current = snap.data()!;
  const result = current.providerPaymentId ? await gateway.fetchPayment(current.providerPaymentId) : await gateway.fetchOrderPayment(current.providerOrderId);
  let paymentState: unknown = { alreadyApplied: true, state: current.status };
  if (result) {
    verifyAgainstIntent(result, current);
    paymentState = await settle(db, intentId, result.state, result.providerPaymentId);
  }
  const refundDocs = await db.collection('paymentRefunds').where('intentId', '==', intentId).get();
  let refundsReconciled = 0;
  for (const doc of refundDocs.docs) {
    const refund = doc.data();
    if (!refund.providerRefundId || ['processed', 'failed'].includes(refund.status)) continue;
    const providerRefund = await gateway.fetchRefund(id(refund.providerRefundId));
    if (providerRefund.amountPaise !== refund.amountPaise) throw new HttpsError('failed-precondition', 'Provider refund amount does not match the refund ledger.');
    await applyRefundStatus(db, intentId, doc.id, providerRefund);
    refundsReconciled += 1;
  }
  return { payment: paymentState, refundsReconciled };
}

async function applyRefundStatus(db: Firestore, intentId: string, refundId: string,
  result: { providerRefundId: string; amountPaise: number; state: 'pending' | 'refunded' | 'failed' }) {
  const intentRef = db.doc(`paymentIntents/${intentId}`), refundRef = db.doc(`paymentRefunds/${refundId}`);
  return db.runTransaction(async tx => {
    const [intentSnap, refundSnap] = await Promise.all([tx.get(intentRef), tx.get(refundRef)]);
    if (!intentSnap.exists || !refundSnap.exists) throw new HttpsError('not-found', 'Refund ledger entry is unavailable.');
    const intent = intentSnap.data()!, refund = refundSnap.data()!;
    if (refund.intentId !== intentId || refund.amountPaise !== result.amountPaise
      || refund.providerRefundId && refund.providerRefundId !== result.providerRefundId) throw new HttpsError('failed-precondition', 'Provider refund does not match the refund ledger.');
    if (refund.status === 'processed' || refund.status === 'failed') return { alreadyApplied: true, state: refund.status };
    const now = nowTimestamp();
    if (result.state === 'pending') {
      tx.update(refundRef, { providerRefundId: result.providerRefundId, status: 'pending', updatedAt: now });
      return { alreadyApplied: false, state: 'pending' };
    }
    const reserved = Math.max(0, (intent.reservedRefundAmountPaise ?? 0) - (refund.amountPaise as number));
    if (result.state === 'failed') {
      tx.update(refundRef, { providerRefundId: result.providerRefundId, status: 'failed', updatedAt: now });
      tx.update(intentRef, { reservedRefundAmountPaise: reserved, updatedAt: now });
      return { alreadyApplied: false, state: 'failed' };
    }
    const refunded = (intent.refundedAmountPaise ?? 0) + (refund.amountPaise as number);
    if (refunded > intent.amountPaise) throw new HttpsError('failed-precondition', 'Refund total exceeds captured payment.');
    const fullyRefunded = refunded === intent.amountPaise;
    tx.update(refundRef, { providerRefundId: result.providerRefundId, status: 'processed', processedAt: now, updatedAt: now });
    tx.update(intentRef, { refundedAmountPaise: refunded, reservedRefundAmountPaise: reserved,
      ...(fullyRefunded ? { status: 'refunded', refundedAt: now } : {}), updatedAt: now });
    if (fullyRefunded && intent.orderId) tx.update(db.doc(`orders/${intent.orderId}`), { 'payment.status': 'refunded', updatedAt: now });
    return { alreadyApplied: false, state: fullyRefunded ? 'refunded' : 'paid' };
  });
}

export async function refundPayment(db: Firestore, gateway: PaymentGateway, input: { intentId: string; amountPaise: number; idempotencyKey: string }) {
  const intentId = id(input.intentId); integer(input.amountPaise, 1); const amountPaise = input.amountPaise, key = id(input.idempotencyKey);
  const ref = db.doc(`paymentIntents/${intentId}`), refundId = createHash('sha256').update(intentId).update('\0').update(key).digest('hex'), refundRef = db.doc(`paymentRefunds/${refundId}`);
  const reserve = await db.runTransaction(async tx => {
    const [intentSnap, refundSnap] = await Promise.all([tx.get(ref), tx.get(refundRef)]);
    if (!intentSnap.exists) throw new HttpsError('not-found', 'Payment order is not available.');
    const intent = intentSnap.data()!;
    if (refundSnap.exists) {
      const saved = refundSnap.data()!;
      if (saved.amountPaise !== amountPaise) throw new HttpsError('already-exists', 'This refund idempotency key was used for a different amount.');
      if (saved.status === 'processed' || saved.status === 'failed') return { existing: saved, intent, needsProvider: false };
      return { existing: saved, intent, needsProvider: true };
    }
    if (intent.status !== 'paid' || intent.providerId !== gateway.providerId || !intent.providerPaymentId) throw new HttpsError('failed-precondition', 'Only a verified payment can be refunded.');
    const refunded = intent.refundedAmountPaise ?? 0, reserved = intent.reservedRefundAmountPaise ?? 0;
    if (!Number.isSafeInteger(refunded) || !Number.isSafeInteger(reserved) || amountPaise > intent.amountPaise - refunded - reserved) {
      throw new HttpsError('failed-precondition', 'Requested refund exceeds the captured amount remaining.');
    }
    const now = nowTimestamp();
    tx.create(refundRef, { intentId, amountPaise, providerRefundId: null, status: 'creating', idempotencyKeyHash: refundId, createdAt: now, updatedAt: now });
    tx.update(ref, { reservedRefundAmountPaise: reserved + amountPaise, updatedAt: now });
    return { existing: null, intent, needsProvider: true };
  });
  if (!reserve.needsProvider) {
    if (!reserve.existing) throw new HttpsError('internal', 'Refund ledger state is unavailable.');
    return { providerRefundId: reserve.existing.providerRefundId, state: reserve.existing.status };
  }
  let result;
  try {
    result = await gateway.refund({ providerPaymentId: reserve.intent.providerPaymentId, amountPaise,
      idempotencyKey: `${intentId}:${refundId}` });
  } catch (error) {
    // Keep the reservation pending after an ambiguous provider error. A retry
    // with the same idempotency key recovers the same provider transaction.
    throw error;
  }
  await db.runTransaction(async tx => {
    const [currentIntent, currentRefund] = await Promise.all([tx.get(ref), tx.get(refundRef)]);
    if (!currentIntent.exists || !currentRefund.exists) throw new HttpsError('unavailable', 'Refund reservation disappeared.');
    const payment = currentIntent.data()!, refund = currentRefund.data()!;
    if (refund.status === 'processed' || refund.status === 'failed') return;
    const reserved = result.state === 'pending' ? (payment.reservedRefundAmountPaise ?? 0)
      : Math.max(0, (payment.reservedRefundAmountPaise ?? 0) - amountPaise);
    const refunded = (payment.refundedAmountPaise ?? 0) + (result.state === 'refunded' ? amountPaise : 0);
    const fullyRefunded = result.state === 'refunded' && refunded === payment.amountPaise;
    tx.update(refundRef, { providerRefundId: result.providerRefundId, status: result.state === 'refunded' ? 'processed' : result.state,
      ...(result.state === 'refunded' ? { processedAt: nowTimestamp() } : {}), updatedAt: nowTimestamp() });
    tx.update(ref, { reservedRefundAmountPaise: reserved, refundedAmountPaise: refunded,
      ...(fullyRefunded ? { status: 'refunded', refundedAt: nowTimestamp() } : {}), updatedAt: nowTimestamp() });
    if (fullyRefunded && payment.orderId) tx.update(db.doc(`orders/${payment.orderId}`), { 'payment.status': 'refunded', updatedAt: nowTimestamp() });
  });
  return { providerRefundId: result.providerRefundId, state: result.state };
}

export function createRefundPaymentHandler(db: Firestore, gateway: PaymentGateway) {
  return async (request: any) => {
    const uid = requireUser(request), data = exact(request.data, ['intentId', 'amountPaise', 'idempotencyKey']);
    const intentId = id(data.intentId); integer(data.amountPaise, 1); id(data.idempotencyKey);
    const snap = await db.doc(`paymentIntents/${intentId}`).get();
    if (!snap.exists) throw new HttpsError('not-found', 'Payment order is not available.');
    const intent = snap.data()!;
    const member = await db.doc(`shops/${id(intent.shopId)}/members/${uid}`).get();
    if (!member.exists || member.data()?.role !== 'owner' || member.data()?.active !== true) throw new HttpsError('permission-denied', 'An active shop owner is required to refund payments.');
    return refundPayment(db, gateway, { intentId, amountPaise: data.amountPaise as number, idempotencyKey: data.idempotencyKey as string });
  };
}

export function createOwnerPaymentLedgerHandler(db: Firestore) {
  return async (request: any) => {
    const uid = requireUser(request), data = exact(request.data, ['shopId', 'afterId']), shopId = id(data.shopId);
    const member = await db.doc(`shops/${shopId}/members/${uid}`).get();
    if (!member.exists || member.data()?.role !== 'owner' || member.data()?.active !== true) throw new HttpsError('permission-denied', 'An active shop owner is required to view payment records.');
    let query = db.collection('paymentIntents').where('shopId', '==', shopId).orderBy('createdAt', 'desc').orderBy('__name__');
    if (data.afterId !== null) {
      const cursorId = id(data.afterId), cursor = await db.doc(`paymentIntents/${cursorId}`).get();
      if (!cursor.exists || cursor.data()?.shopId !== shopId) throw new HttpsError('invalid-argument', 'Invalid payment cursor.');
      query = query.startAfter(cursor) as typeof query;
    }
    const page = await query.limit(25).get();
    const items = await Promise.all(page.docs.map(async doc => {
      const value = doc.data();
      const refunds = await db.collection('paymentRefunds').where('intentId', '==', doc.id).orderBy('createdAt', 'desc').limit(25).get();
      return { id: doc.id, orderId: value.orderId ?? null, quoteId: value.quoteId, providerId: value.providerId,
        providerOrderId: value.providerOrderId ?? null, providerPaymentId: value.providerPaymentId ?? null,
        status: value.status, amountPaise: value.amountPaise, currency: value.currency,
        refundedAmountPaise: value.refundedAmountPaise ?? 0, reservedRefundAmountPaise: value.reservedRefundAmountPaise ?? 0,
        createdAt: value.createdAt, updatedAt: value.updatedAt,
        refunds: refunds.docs.map(refund => ({ id: refund.id, amountPaise: refund.data().amountPaise,
          providerRefundId: refund.data().providerRefundId ?? null, status: refund.data().status,
          createdAt: refund.data().createdAt, updatedAt: refund.data().updatedAt })) };
    }));
    const memberAfter = await db.doc(`shops/${shopId}/members/${uid}`).get();
    if (!memberAfter.exists || memberAfter.data()?.role !== 'owner' || memberAfter.data()?.active !== true) throw new HttpsError('permission-denied', 'Shop owner access changed.');
    return { payments: items, nextCursor: page.size === 25 ? page.docs.at(-1)?.id ?? null : null, more: page.size === 25 };
  };
}

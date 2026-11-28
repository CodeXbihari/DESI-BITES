import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { Timestamp, getFirestore } from 'firebase-admin/firestore';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getEmulatorApp, getEmulatorFirestore, getEmulatorQuoteStore } from './adminQuoteStore.ts';
import { adminOrderStore } from './adminOrderStore.ts';
import { createConfirmationHandler, createOrderLookupHandler } from './orderService.ts';
import { requireQuoteEmulators } from './emulatorOnly.ts';
import { createQuoteHandler } from './quoteService.ts';
import { getAuth } from 'firebase-admin/auth';
import { createAdminHandler } from './adminService.ts';
import { createStaffHandler } from './staffService.ts';
import { createLocationHandler } from './locationService.ts';
import { defineSecret } from 'firebase-functions/params';
import { createCustomerOtpHandlers } from './msg91AuthService.ts';
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { createNotificationDispatcher, createNotificationHandler, deriveOrderNotificationEvents } from './notificationService.ts';
import type { NotificationEvent } from './notificationService.ts';
import { getMessaging } from 'firebase-admin/messaging';
import { requireCallableAppCheck, shouldEnforceCallableAppCheck } from './appCheck.ts';

const msg91AuthKey = defineSecret('MSG91_AUTH_KEY');
const msg91OtpTemplateId = defineSecret('MSG91_OTP_TEMPLATE_ID');

function customerOtpHandlers() {
  const app = getApps().find(item => item.name === '[DEFAULT]') ?? initializeApp();
  const db = getFirestore(app);
  const auth = getAuth(app);
  return createCustomerOtpHandlers({ db, auth, secrets: () => ({ authKey: msg91AuthKey.value(), templateId: msg91OtpTemplateId.value() }) });
}

// Real customer OTP functions. Existing quote/order/staff/location callables
// remain emulator guarded; these are the only functions bound to MSG91 secrets.
export const customerOtpSend = onCall({ region: 'us-central1', secrets: [msg91AuthKey, msg91OtpTemplateId], maxInstances: 10, enforceAppCheck: shouldEnforceCallableAppCheck() }, request => {
  requireCallableAppCheck(request); return customerOtpHandlers().send(request);
});
export const customerOtpResend = onCall({ region: 'us-central1', secrets: [msg91AuthKey, msg91OtpTemplateId], maxInstances: 10, enforceAppCheck: shouldEnforceCallableAppCheck() }, request => {
  requireCallableAppCheck(request); return customerOtpHandlers().resend(request);
});
export const customerOtpVerify = onCall({ region: 'us-central1', secrets: [msg91AuthKey, msg91OtpTemplateId], maxInstances: 10, enforceAppCheck: shouldEnforceCallableAppCheck() }, request => {
  requireCallableAppCheck(request); return customerOtpHandlers().verify(request);
});

function notificationDb() {
  const app = getApps().find(item => item.name === '[DEFAULT]') ?? initializeApp();
  return getFirestore(app);
}

export const notificationManage = onCall({ region: 'us-central1', maxInstances: 10, enforceAppCheck: shouldEnforceCallableAppCheck() }, request => {
  requireCallableAppCheck(request);
  return createNotificationHandler(notificationDb(), () => Timestamp.now())(request);
});

// Notifications are derived only from trusted order writes. The outbox is
// server-only by Firestore Rules and deterministic per order event/version.
export const queueOrderNotifications = onDocumentUpdated({ document: 'orders/{orderId}', region: 'us-central1', retry: true }, async event => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  const events = deriveOrderNotificationEvents(event.params.orderId, before, after);
  if (!events.length) return;
  const db = notificationDb();
  await db.runTransaction(async tx => {
    const refs = events.map(item => db.doc(`notificationOutbox/${item.id}`));
    const existing = await Promise.all(refs.map(ref => tx.get(ref)));
    refs.forEach((ref, index) => {
      if (!existing[index].exists) tx.create(ref, { ...events[index], status: 'pending', createdAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() + 90 * 24 * 60 * 60 * 1000) });
    });
  });
});

export const dispatchOrderNotification = onDocumentCreated({ document: 'notificationOutbox/{eventId}', region: 'us-central1', retry: true }, async event => {
  const data = event.data?.data() as NotificationEvent | undefined;
  if (!data) return;
  const db = notificationDb();
  // Never call FCM from any Firebase emulator, even if a real app credential
  // happens to exist in the local environment.
  const result = await createNotificationDispatcher(db, getMessaging(), { emulator: process.env.FUNCTIONS_EMULATOR === 'true' })(data);
  await event.data?.ref.set({ status: result.status, sentCount: result.sent, dispatchedAt: Timestamp.now() }, { merge: true });
});

export const createCustomerQuote = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, async request => {
  requireCallableAppCheck(request);
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to request a quote.');
  // Lazy initialization allows CLI discovery without opening any database.
  // Invocation outside the explicit local suite fails closed before Admin use.
  try { requireQuoteEmulators(); }
  catch { throw new HttpsError('failed-precondition', 'This test endpoint is available only in the local emulator suite.'); }
  const handler = createQuoteHandler(getEmulatorQuoteStore(), () => {
    const time = Timestamp.now();
    return { seconds: time.seconds, nanoseconds: time.nanoseconds };
  });
  return handler(request);
});

function orderStoreForRequest(auth: unknown) {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in to access orders.');
  try { requireQuoteEmulators(); }
  catch { throw new HttpsError('failed-precondition', 'Orders are available only in the local emulator suite.'); }
  return adminOrderStore(getEmulatorFirestore());
}
export const confirmCustomerOrder = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, async request => {
  requireCallableAppCheck(request);
  const store = orderStoreForRequest(request.auth);
  return createConfirmationHandler(store, () => {
    const time = Timestamp.now();
    return { seconds: time.seconds, nanoseconds: time.nanoseconds };
  })(request);
});
export const getCustomerOrder = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, request => {
  requireCallableAppCheck(request);
  return createOrderLookupHandler(orderStoreForRequest(request.auth))(request);
});

export const adminManage = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, request => {
  requireCallableAppCheck(request);
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to manage a shop.');
  try { requireQuoteEmulators(); }
  catch { throw new HttpsError('failed-precondition', 'Shop management is available only in the isolated emulator suite.'); }
  const db = getEmulatorFirestore();
  return createAdminHandler(db, uid => getAuth(getEmulatorApp()).getUser(uid))(request);
});

export const staffManage = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, request => {
  requireCallableAppCheck(request);
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to access delivery operations.');
  try { requireQuoteEmulators(); }
  catch { throw new HttpsError('failed-precondition', 'Staff operations are available only in the isolated emulator suite.'); }
  const db = getEmulatorFirestore();
  const auth = getAuth(getEmulatorApp());
  return createStaffHandler(db, uid => auth.getUser(uid), () => Timestamp.now())(request);
});

export const locationManage = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, request => {
  requireCallableAppCheck(request);
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to share or view live location.');
  try { requireQuoteEmulators(); }
  catch { throw new HttpsError('failed-precondition', 'Live location is available only in the isolated emulator suite.'); }
  return createLocationHandler(getEmulatorFirestore())(request);
});

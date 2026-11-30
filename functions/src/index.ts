import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { auth as authTriggers } from 'firebase-functions/v1';
import { Timestamp } from 'firebase-admin/firestore';
import { adminOrderStore } from './adminOrderStore.ts';
import { createConfirmationHandler, createOrderLookupHandler } from './orderService.ts';
import { getBackendRuntime } from './backendRuntime.ts';
import { adminQuoteStore } from './adminQuoteStore.ts';
import { createQuoteHandler } from './quoteService.ts';
import { buildDemoQuote, buildProductionQuote } from './domain/quote.ts';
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
import { configuredPaymentGateway } from './payments/gateway.ts';
import { createOwnerPaymentLedgerHandler, createPaymentIntentHandler, createRefundPaymentHandler, createVerifyPaymentHandler, processVerifiedPaymentWebhook, reconcilePayment } from './payments/paymentService.ts';
import { PaymentGatewayError } from './payments/gateway.ts';
import { logOperationalFailure } from './safeLog.ts';
import { enforceRateLimit } from './rateLimit.ts';
import { ensureSupabaseRole } from './auth/supabaseRole.ts';

const msg91AuthKey = defineSecret('MSG91_AUTH_KEY');
const msg91OtpTemplateId = defineSecret('MSG91_OTP_TEMPLATE_ID');
const razorpayKeyId = defineSecret('RAZORPAY_KEY_ID');
const razorpayKeySecret = defineSecret('RAZORPAY_KEY_SECRET');
const razorpayWebhookSecret = defineSecret('RAZORPAY_WEBHOOK_SECRET');
const razorpaySecrets = [razorpayKeyId, razorpayKeySecret, razorpayWebhookSecret];

export const provisionSupabaseRole = authTriggers.user().onCreate(async user => {
  const runtime = getBackendRuntime();
  if (runtime.mode === 'production') await ensureSupabaseRole(getAuth(runtime.app), user.uid);
});

function paymentGateway() {
  return configuredPaymentGateway({ keyId: razorpayKeyId.value(), keySecret: razorpayKeySecret.value(), webhookSecret: razorpayWebhookSecret.value() });
}

function customerOtpHandlers() {
  const runtime = getBackendRuntime();
  const auth = getAuth(runtime.app);
  return createCustomerOtpHandlers({
    db: runtime.db, auth,
    secrets: () => ({ authKey: msg91AuthKey.value(), templateId: msg91OtpTemplateId.value() }),
    prepareAccount: runtime.mode === 'production' ? uid => ensureSupabaseRole(auth, uid) : undefined,
  });
}

// MSG91 credentials are bound only to these customer OTP callables.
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
  return getBackendRuntime().db;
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
  const runtime = getBackendRuntime();
  const db = runtime.db;
  // Never call FCM from any Firebase emulator, even if a real app credential
  // happens to exist in the local environment.
  const result = await createNotificationDispatcher(db, getMessaging(runtime.app), { emulator: runtime.mode === 'emulator' })(data);
  await event.data?.ref.set({ status: result.status, sentCount: result.sent, dispatchedAt: Timestamp.now() }, { merge: true });
});

export const createCustomerQuote = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, async request => {
  requireCallableAppCheck(request);
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to request a quote.');
  // Lazy initialization allows CLI discovery without opening any database.
  // Invocation outside the explicit local suite fails closed before Admin use.
  let runtime;
  try { runtime = getBackendRuntime(); }
  catch { throw new HttpsError('failed-precondition', 'The trusted order backend is not configured for this environment.'); }
  if (runtime.mode === 'production') await enforceRateLimit(runtime.db, request.auth.uid, 'customerQuote');
  const handler = createQuoteHandler(adminQuoteStore(runtime.db), () => {
    const time = Timestamp.now();
    return { seconds: time.seconds, nanoseconds: time.nanoseconds };
  }, runtime.mode === 'production' ? buildProductionQuote : buildDemoQuote);
  return handler(request);
});

function orderStoreForRequest(auth: unknown) {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in to access orders.');
  try { const runtime = getBackendRuntime(); return { runtime, store: adminOrderStore(runtime.db) }; }
  catch { throw new HttpsError('failed-precondition', 'The trusted order backend is not configured for this environment.'); }
}
export const confirmCustomerOrder = onCall({ region: 'us-central1', secrets: razorpaySecrets, enforceAppCheck: shouldEnforceCallableAppCheck() }, async request => {
  requireCallableAppCheck(request);
  const { runtime, store } = orderStoreForRequest(request.auth);
  if (runtime.mode === 'production') await enforceRateLimit(runtime.db, request.auth?.uid, 'customerOrder');
  const gateway = runtime.mode === 'production' ? paymentGateway() : null;
  if (runtime.mode === 'production' && !gateway) throw new HttpsError('failed-precondition', 'Online payment is required, but a payment provider has not been configured. No order was placed.');
  return createConfirmationHandler(store, () => {
    const time = Timestamp.now();
    return { seconds: time.seconds, nanoseconds: time.nanoseconds };
  }, runtime.mode === 'production' ? buildProductionQuote : buildDemoQuote,
  runtime.mode === 'production' ? 'paid' : 'unpaid', runtime.mode === 'production')(request);
});
export const getCustomerOrder = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, request => {
  requireCallableAppCheck(request);
  const { runtime, store } = orderStoreForRequest(request.auth);
  return (async () => {
    if (runtime.mode === 'production') await enforceRateLimit(runtime.db, request.auth?.uid, 'customerOrder');
    return createOrderLookupHandler(store)(request);
  })();
});

export const adminManage = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, async request => {
  requireCallableAppCheck(request);
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to manage a shop.');
  let runtime;
  try { runtime = getBackendRuntime(); }
  catch { throw new HttpsError('failed-precondition', 'Shop management is not configured for this environment.'); }
  if (runtime.mode === 'production') await enforceRateLimit(runtime.db, request.auth.uid, 'admin');
  return createAdminHandler(runtime.db, uid => getAuth(runtime.app).getUser(uid), { requirePaidOrders: runtime.mode === 'production' })(request);
});

export const staffManage = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, async request => {
  requireCallableAppCheck(request);
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to access delivery operations.');
  let runtime;
  try { runtime = getBackendRuntime(); }
  catch { throw new HttpsError('failed-precondition', 'Staff operations are not configured for this environment.'); }
  if (runtime.mode === 'production') await enforceRateLimit(runtime.db, request.auth.uid, 'staff');
  const auth = getAuth(runtime.app);
  return createStaffHandler(runtime.db, uid => auth.getUser(uid), () => Timestamp.now(), { requirePaidOrders: runtime.mode === 'production' })(request);
});

export const locationManage = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck() }, async request => {
  requireCallableAppCheck(request);
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to share or view live location.');
  let runtime;
  try { runtime = getBackendRuntime(); }
  catch { throw new HttpsError('failed-precondition', 'Live location is not configured for this environment.'); }
  if (runtime.mode === 'production') await enforceRateLimit(runtime.db, request.auth.uid, 'location');
  return createLocationHandler(runtime.db, () => Timestamp.now(), { requirePaidOrders: runtime.mode === 'production' })(request);
});

export const createCustomerPaymentOrder = onCall({ region: 'us-central1', secrets: razorpaySecrets, enforceAppCheck: shouldEnforceCallableAppCheck(), maxInstances: 10 }, async request => {
  requireCallableAppCheck(request);
  let runtime; try { runtime = getBackendRuntime(); } catch { throw new HttpsError('failed-precondition', 'Payment backend is not configured.'); }
  if (runtime.mode !== 'production') throw new HttpsError('failed-precondition', 'Online payment is unavailable in the local emulator.');
  const gateway = paymentGateway();
  if (!gateway) throw new HttpsError('failed-precondition', 'Choose and configure the café payment provider before accepting payments.');
  await enforceRateLimit(runtime.db, request.auth?.uid, 'paymentCreate');
  return createPaymentIntentHandler(runtime.db, gateway)(request);
});

export const verifyCustomerPayment = onCall({ region: 'us-central1', secrets: razorpaySecrets, enforceAppCheck: shouldEnforceCallableAppCheck(), maxInstances: 10 }, async request => {
  requireCallableAppCheck(request);
  let runtime; try { runtime = getBackendRuntime(); } catch { throw new HttpsError('failed-precondition', 'Payment backend is not configured.'); }
  if (runtime.mode !== 'production') throw new HttpsError('failed-precondition', 'Online payment is unavailable in the local emulator.');
  const gateway = paymentGateway();
  if (!gateway) throw new HttpsError('failed-precondition', 'Choose and configure the café payment provider before accepting payments.');
  await enforceRateLimit(runtime.db, request.auth?.uid, 'paymentVerify');
  return createVerifyPaymentHandler(runtime.db, gateway)(request);
});

export const requestPaymentRefund = onCall({ region: 'us-central1', secrets: razorpaySecrets, enforceAppCheck: shouldEnforceCallableAppCheck(), maxInstances: 5 }, async request => {
  requireCallableAppCheck(request);
  let runtime; try { runtime = getBackendRuntime(); } catch { throw new HttpsError('failed-precondition', 'Payment backend is not configured.'); }
  if (runtime.mode !== 'production') throw new HttpsError('failed-precondition', 'Refunds are unavailable in the local emulator.');
  const gateway = paymentGateway();
  if (!gateway) throw new HttpsError('failed-precondition', 'Choose and configure the café payment provider before processing refunds.');
  await enforceRateLimit(runtime.db, request.auth?.uid, 'paymentRefund');
  return createRefundPaymentHandler(runtime.db, gateway)(request);
});

export const ownerPaymentLedger = onCall({ region: 'us-central1', enforceAppCheck: shouldEnforceCallableAppCheck(), maxInstances: 10 }, async request => {
  requireCallableAppCheck(request);
  let runtime; try { runtime = getBackendRuntime(); } catch { throw new HttpsError('failed-precondition', 'Payment backend is not configured.'); }
  if (runtime.mode !== 'production') throw new HttpsError('failed-precondition', 'Payment ledger is unavailable in the local emulator.');
  await enforceRateLimit(runtime.db, request.auth?.uid, 'admin');
  return createOwnerPaymentLedgerHandler(runtime.db)(request);
});

export const reconcileOwnerPayment = onCall({ region: 'us-central1', secrets: razorpaySecrets, enforceAppCheck: shouldEnforceCallableAppCheck(), maxInstances: 5 }, async request => {
  requireCallableAppCheck(request);
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in before reconciling a payment.');
  let runtime; try { runtime = getBackendRuntime(); } catch { throw new HttpsError('failed-precondition', 'Payment backend is not configured.'); }
  if (runtime.mode !== 'production') throw new HttpsError('failed-precondition', 'Payment reconciliation is unavailable in the local emulator.');
  const gateway = paymentGateway();
  if (!gateway) throw new HttpsError('failed-precondition', 'Configure Razorpay before reconciling payments.');
  await enforceRateLimit(runtime.db, request.auth.uid, 'paymentVerify');
  const data = exactPaymentInput(request.data, ['shopId', 'intentId']);
  const shopId = data.shopId as string, intentId = data.intentId as string;
  const snap = await runtime.db.doc(`paymentIntents/${intentId}`).get();
  if (!snap.exists || snap.data()?.shopId !== shopId) throw new HttpsError('not-found', 'Payment is not available.');
  const member = await runtime.db.doc(`shops/${shopId}/members/${request.auth.uid}`).get();
  if (!member.exists || member.data()?.role !== 'owner' || member.data()?.active !== true) throw new HttpsError('permission-denied', 'An active shop owner is required to reconcile payments.');
  return reconcilePayment(runtime.db, gateway, intentId);
});

export const paymentProviderWebhook = onRequest({ region: 'us-central1', secrets: razorpaySecrets, maxInstances: 10 }, async (request, response) => {
  const gateway = paymentGateway();
  if (!gateway) { response.status(503).send('Payment provider is not configured.'); return; }
  try {
    const runtime = getBackendRuntime();
    if (runtime.mode !== 'production') { response.status(404).send('Not found.'); return; }
    if (request.method !== 'POST' || !request.rawBody) { response.status(400).send('Invalid webhook request.'); return; }
    await processVerifiedPaymentWebhook(runtime.db, gateway, { rawBody: request.rawBody, headers: request.headers });
    response.status(200).send('ok');
  } catch (error) {
    logOperationalFailure('payment_webhook_failed', error);
    if (error instanceof PaymentGatewayError && !error.retryable) {
      response.status(400).send('Invalid webhook signature or payload.');
    } else {
      // Provider/Firestore outages must be retried; do not acknowledge them.
      response.status(500).send('Webhook processing failed.');
    }
  }
});

function exactPaymentInput(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpsError('invalid-argument', 'Invalid payment request.');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).length !== keys.length || keys.some(key => !Object.hasOwn(input, key))) throw new HttpsError('invalid-argument', 'Invalid payment request.');
  if (typeof input.shopId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.shopId)
    || typeof input.intentId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.intentId)) throw new HttpsError('invalid-argument', 'Invalid payment reference.');
  return input;
}

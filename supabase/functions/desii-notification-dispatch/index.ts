import postgres from 'npm:postgres@3.4.7';
import { GoogleAuth } from 'npm:google-auth-library@10.5.0';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { notificationRecipientAllowed, resolveNotificationRuntime } from '../_shared/notificationIsolation.ts';

const databaseUrl = Deno.env.get('SUPABASE_DB_URL');
const sql = databaseUrl ? postgres(databaseUrl, { max: 2, prepare: false }) : null;
const copy: Record<string, string> = {
  paid_order_placed: 'Your payment is confirmed and your order has been placed.',
  new_paid_order: 'A new paid order is ready for your kitchen.',
  cod_order_placed: 'Your cash on delivery order has been placed. Pay the delivery partner when it arrives.',
  new_cod_order: 'A new cash on delivery order is ready for your kitchen.',
  cash_collected: 'Cash payment has been recorded for your order.',
  order_accepted: 'Your order has been accepted.',
  order_rejected: 'The shop could not accept your order.',
  order_preparing: 'The kitchen has started preparing your order.',
  order_progress: 'Your order has moved to the next preparation step.',
  ready_for_pickup: 'Your order is ready for pickup.',
  delivery_assigned: 'A delivery partner has been assigned to your order.',
  delivery_ready_assignment: 'You have a new delivery. The order is ready for pickup.',
  delivery_assignment_updated: 'A delivery assignment has changed.',
  delivery_picked_up: 'Your delivery partner picked up your order.',
  delivery_arriving: 'Your delivery partner is nearby.',
  delivery_progress: 'There is a new update on your delivery.',
  refund_processed: 'A refund has been processed. Check your order for details.',
  refund_failed: 'A refund could not be processed. Check your order for details.',
  order_completed: 'Your order has been completed.',
  order_cancelled: 'Your order or delivery has been cancelled.',
};

function authorized(request: Request) {
  const key = Deno.env.get('DESII_NOTIFICATION_DISPATCH_KEY') ?? '';
  const received = request.headers.get('authorization') ?? '';
  if (key.length < 32) return false;
  const supplied = Buffer.from(received), expected = Buffer.from('Bearer ' + key);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

Deno.serve(async request => {
  if (request.method !== 'POST' || !authorized(request)) return new Response(null, { status: 401 });
  const config = Deno.env.get('FIREBASE_FCM_SERVICE_ACCOUNT_JSON');
  if (!sql || !config) return new Response('FCM dispatcher is not configured.', { status: 503 });
  let credentials: Record<string, unknown>;
  let runtime: ReturnType<typeof resolveNotificationRuntime>;
  let token: string | null;
  try {
    credentials = JSON.parse(config);
    runtime = resolveNotificationRuntime({
      environment: Deno.env.get('DESII_ENVIRONMENT'),
      supabaseUrl: Deno.env.get('SUPABASE_URL'),
      firebaseProjectId: Deno.env.get('DESII_FCM_PROJECT_ID'),
      firebaseServiceAccountProjectId: typeof credentials.project_id === 'string' ? credentials.project_id : undefined,
      allowedRecipientUids: Deno.env.get('DESII_STAGING_ALLOWED_RECIPIENT_UIDS'),
      allowedDeviceTokenHashes: Deno.env.get('DESII_STAGING_ALLOWED_DEVICE_TOKEN_SHA256'),
    });
    const auth = new GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/firebase.messaging'] });
    token = await auth.getAccessToken();
    if (!token) return new Response('FCM credentials unavailable.', { status: 503 });
  } catch {
    return new Response('Notification environment is not safely configured.', { status: 503 });
  }
  const lease = randomUUID();
  let ownsLease = false;
  try {
    const body = await request.json().catch(() => ({}));
    const verifyFcm = body?.mode === 'verify-fcm';
    const [job] = await sql`select exists(select 1 from desii_private.ready_notification_deliveries) as ready`;
    if (!verifyFcm && !job.ready) return Response.json({ sent: 0, retried: 0, failed: 0 });
    const acquired = await sql`insert into desii_private.notification_dispatch_lease(id,owner,expires_at)
      values(true,${lease},now()+interval '90 seconds')
      on conflict(id) do update set owner=excluded.owner,expires_at=excluded.expires_at
      where notification_dispatch_lease.expires_at<=now() returning owner`;
    if (!acquired.length) return Response.json({ busy: true }, { status: 202 });
    ownsLease = true;
    if (verifyFcm) {
      const checked = await fetch(`https://fcm.googleapis.com/v1/projects/${runtime.firebaseProjectId}/messages:send`, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ validate_only: true, message: { topic: 'desii-verify-' + randomUUID(), data: { check: 'permission' } } }),
        signal: AbortSignal.timeout(8000),
      });
      const result = await checked.json().catch(() => null);
      const reason = result?.error?.details?.find((item: { reason?: string }) => /^[A-Z_0-9]{1,80}$/.test(item.reason ?? ''))?.reason;
      return Response.json({ validated: checked.ok, providerStatus: checked.status, ...(reason ? { reason } : {}) },
        { status: checked.ok ? 200 : 502 });
    }
    let sent = 0, retried = 0, failed = 0;
    const deadline = Date.now() + 22_000;
    for (let index = 0; index < 25 && Date.now() < deadline; index++) {
      const [job] = await sql`select * from desii_private.claim_notification_delivery()`;
      if (!job) break;
      const eventType = job.payload.eventType;
      let outcome: 'sent' | 'retry' | 'invalid' | 'failed' = 'failed';
      const [registration] = await sql`select uid from desii_private.notification_tokens
        where id=${job.token_id} and token=${job.token} limit 1`;
      const tokenHash = createHash('sha256').update(job.token).digest('hex');
      const recipientAllowed = typeof registration?.uid === 'string'
        && notificationRecipientAllowed(runtime, registration.uid, tokenHash);
      if (Object.hasOwn(copy, eventType) && recipientAllowed) {
        try {
          const response = await fetch(`https://fcm.googleapis.com/v1/projects/${runtime.firebaseProjectId}/messages:send`, {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: {
              token: job.token,
              data: { eventId: job.event_id, eventType, audience: job.payload.audience, orderId: job.order_id, title: 'Desi Bites', body: copy[eventType] },
              ...(job.payload.platform === 'web' ? { webpush: { headers: { Urgency: 'high' } } } : {
                notification: { title: 'Desi Bites', body: copy[eventType] },
                android: { priority: 'high', notification: { channel_id: 'order_updates', tag: job.event_id } },
                apns: { headers: { 'apns-collapse-id': job.event_id }, payload: { aps: { sound: 'default' } } },
              }),
            }}),
            signal: AbortSignal.timeout(8000),
          });
          if (response.ok) outcome = 'sent';
          else {
            const failure = await response.json().catch(() => ({}));
            if (failure.error?.details?.some((detail: { errorCode?: string }) => detail.errorCode === 'UNREGISTERED')) outcome = 'invalid';
            else if ([401, 403, 429].includes(response.status) || response.status >= 500) outcome = 'retry';
          }
        } catch {
          outcome = 'retry';
        }
      }
      await sql`select desii_private.finish_notification_delivery(${job.event_id},${job.token_id},${job.attempt},${outcome})`;
      if (outcome === 'sent') sent++;
      else if (outcome === 'retry' && job.attempt < 8) retried++;
      else failed++;
    }
    return Response.json({ sent, retried, failed });
  } catch {
    console.error('Desii notification dispatch failed.');
    return new Response('Dispatch temporarily unavailable.', { status: 502 });
  } finally {
    if (ownsLease) await sql`delete from desii_private.notification_dispatch_lease where owner=${lease}`.catch(() => {});
  }
});

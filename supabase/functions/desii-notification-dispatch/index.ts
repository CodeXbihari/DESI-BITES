import postgres from 'npm:postgres@3.4.7';
import { GoogleAuth } from 'npm:google-auth-library@10.5.0';
import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const databaseUrl = Deno.env.get('SUPABASE_DB_URL');
const sql = databaseUrl ? postgres(databaseUrl, { max: 2, prepare: false }) : null;
const copy: Record<string, string> = {
  new_paid_order: 'A new paid order is ready for your kitchen.',
  order_accepted: 'Your order has been accepted.',
  order_rejected: 'The shop could not accept your order.',
  order_preparing: 'The kitchen has started preparing your order.',
  order_progress: 'Your order has moved to the next preparation step.',
  ready_for_pickup: 'Your order is ready for pickup.',
  delivery_assigned: 'A delivery partner has been assigned to your order.',
  delivery_progress: 'There is a new update on your delivery.',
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
  try {
    const credentials = JSON.parse(config);
    if (credentials.project_id !== 'desi-bytes-dbc89') return new Response('FCM project mismatch.', { status: 503 });
    const auth = new GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/firebase.messaging'] });
    const token = await auth.getAccessToken();
    if (!token) return new Response('FCM credentials unavailable.', { status: 503 });
    let sent = 0, retried = 0, failed = 0;
    const deadline = Date.now() + 22_000;
    for (let index = 0; index < 25 && Date.now() < deadline; index++) {
      const [job] = await sql`select * from desii_private.claim_notification_delivery()`;
      if (!job) break;
      const eventType = job.payload.eventType;
      let outcome: 'sent' | 'retry' | 'invalid' | 'failed' = 'failed';
      if (Object.hasOwn(copy, eventType)) {
        try {
          const response = await fetch('https://fcm.googleapis.com/v1/projects/desi-bytes-dbc89/messages:send', {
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
  }
});

import postgres from 'npm:postgres@3.4.7';
import { GoogleAuth } from 'npm:google-auth-library@10.5.0';
import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const databaseUrl = Deno.env.get('SUPABASE_DB_URL');
const sql = databaseUrl ? postgres(databaseUrl, { max: 2, prepare: false }) : null;
const copy: Record<string, string> = {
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
    let sent = 0;
    for (let index = 0; index < 25; index++) {
      const result = await sql.begin(async tx => {
        const [job] = await tx`
          select e.id,e.order_id,e.recipient_uid,e.payload,t.id as token_id,t.token
          from desii_private.notification_outbox e
          join public.orders o on o.id=e.order_id
          join desii_private.notification_preferences p on p.uid=e.recipient_uid
          join desii_private.notification_tokens t on t.uid=e.recipient_uid
          left join public.delivery_assignments a on a.order_id=o.id
          left join public.shop_members m on m.shop_id=o.shop_id and m.uid=e.recipient_uid
          left join desii_private.notification_deliveries d on d.event_id=e.id and d.token_id=t.id
          where e.expires_at > now() and d.event_id is null and (
            (e.payload->>'audience'='customer' and o.customer_uid=e.recipient_uid and p.settings->>'customerOrderUpdates'='true')
            or (e.payload->>'audience'='staff' and a.partner_uid=e.recipient_uid and m.role='delivery' and m.active and p.settings->>'staffDeliveryAssignments'='true')
          )
          order by e.created_at limit 1 for update of e skip locked`;
        if (!job) return 'empty';
        const eventType = job.payload.eventType;
        if (!copy[eventType]) throw new Error('Unknown notification type');
        const response = await fetch('https://fcm.googleapis.com/v1/projects/desi-bytes-dbc89/messages:send', {
          method:'POST', headers:{ Authorization:'Bearer ' + token,'Content-Type':'application/json' },
          body:JSON.stringify({ message:{
            token:job.token, notification:{title:'Desi Bites',body:copy[eventType]},
            data:{eventId:job.id,eventType,audience:job.payload.audience,orderId:job.order_id},
            android:{priority:'high',notification:{channel_id:'order_updates'}},
            apns:{payload:{aps:{sound:'default'}}},
          }}), signal:AbortSignal.timeout(8000),
        });
        if (!response.ok) {
          const failure = await response.json().catch(() => ({}));
          if (!failure.error?.details?.some((detail: { errorCode?: string }) => detail.errorCode === 'UNREGISTERED')) {
            throw new Error('FCM dispatch failed');
          }
          await tx`delete from desii_private.notification_tokens where id=${job.token_id} and uid=${job.recipient_uid}`;
          return 'invalid';
        }
        await tx`insert into desii_private.notification_deliveries(event_id,token_id,result,expires_at)
          values(${job.id},${job.token_id},'{"status":"sent"}'::jsonb,now()+interval '90 days') on conflict do nothing`;
        return 'sent';
      });
      if (result === 'empty') break;
      if (result === 'sent') sent++;
    }
    return Response.json({ sent });
  } catch {
    console.error('Desii notification dispatch failed.');
    return new Response('Dispatch temporarily unavailable.', { status: 502 });
  }
});

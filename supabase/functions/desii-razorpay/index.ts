import postgres from 'npm:postgres@3.4.7';
import { createHash } from 'node:crypto';
import { verifyRazorpaySignature } from './signatures.mjs';
import { findProviderOrderByReceipt, ProviderOrderLookupError } from './orderLookup.mjs';
import { razorpayKeyMatchesProject } from '../_shared/razorpayCredentials.ts';
import { allowedOrigins, isAllowedOrigin } from '../_shared/originPolicy.ts';

const env = (name: string) => Deno.env.get(name);
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
function id(value: unknown): string {
  if (typeof value !== 'string' || !idPattern.test(value)) throw new RequestError(400, 'Invalid reference.');
  return value;
}
function money(value: unknown): number {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) {
    throw new RequestError(400, 'Invalid amount.');
  }
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 1) throw new RequestError(400, 'Invalid amount.');
  return amount;
}
const stableId = (...parts: string[]) => createHash('sha256').update(parts.join('\0')).digest('hex');
const instant = (value: Date) => ({ seconds: Math.floor(value.valueOf() / 1000),
  nanoseconds: value.getUTCMilliseconds() * 1_000_000 });
const serviceUrl = env('SUPABASE_URL');
const databaseUrl = env('SUPABASE_DB_URL');
const sql = databaseUrl ? postgres(databaseUrl, { max: 2, prepare: false }) : null;
const appOrigins = allowedOrigins(env('DESII_WEB_ORIGIN'));

function credentials() {
  const publicKey = env('RAZORPAY_KEY_ID');
  const apiSecret = env('RAZORPAY_KEY_SECRET');
  const webhookSecret = env('RAZORPAY_WEBHOOK_SECRET');
  const mode = env('RAZORPAY_MODE');
  if (!razorpayKeyMatchesProject(env('SUPABASE_URL'), publicKey, mode) || !apiSecret || !webhookSecret) {
    throw new RequestError(503, 'Razorpay is not configured for this environment.');
  }
  return { publicKey, apiSecret, webhookSecret };
}

async function provider(path: string, body?: Record<string, unknown>, refundKey?: string) {
  const { publicKey, apiSecret } = credentials();
  const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Basic ' + btoa(publicKey + ':' + apiSecret),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(refundKey ? { 'X-Refund-Idempotency': refundKey } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new RequestError(502, 'Razorpay has not confirmed the request. Retry the same reference.');
  return await response.json();
}

async function verifiedUser(request: Request) {
  const authorization = request.headers.get('authorization');
  const apikey = request.headers.get('apikey');
  if (!authorization?.startsWith('Bearer ') || !apikey?.startsWith('sb_publishable_') || !serviceUrl) {
    throw new RequestError(401, 'Authenticated Supabase session required.');
  }
  const result = await fetch(serviceUrl + '/rest/v1/rpc/desii_session_uid', {
    method: 'POST', headers: { authorization, apikey, 'Content-Type': 'application/json' }, body: '{}',
    signal: AbortSignal.timeout(6000),
  });
  if (!result.ok) throw new RequestError(401, 'Supabase session could not be verified.');
  const uid = await result.json();
  if (typeof uid !== 'string' || !idPattern.test(uid)) throw new RequestError(401, 'Authenticated Supabase session required.');
  return uid;
}

function verifyPaymentMatches(intent: Record<string, unknown>, payment: Record<string, unknown>) {
  if (id(payment.order_id) !== intent.provider_order_id || money(payment.amount) !== money(intent.amount_paise)
    || payment.currency !== 'INR') throw new RequestError(409, 'Razorpay payment does not match the stored intent.');
}

Deno.serve(async request => {
  const origin = request.headers.get('origin');
  const headers = { 'Content-Type': 'application/json',
    ...(isAllowedOrigin(appOrigins, origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin',
      'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } : {}) };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method === 'OPTIONS') return isAllowedOrigin(appOrigins, origin) ? new Response(null, { status: 204, headers }) : json({}, 403);
  if (request.method !== 'POST' || !sql) return json({ message: 'Payment endpoint unavailable.' }, 503);

  try {
    // The webhook path authenticates the exact raw bytes with Razorpay HMAC.
    if (new URL(request.url).pathname.endsWith('/webhook')) {
      const raw = new Uint8Array(await request.arrayBuffer());
      if (raw.byteLength > 256_000 || !verifyRazorpaySignature(credentials().webhookSecret, raw, request.headers.get('x-razorpay-signature'))) {
        throw new RequestError(401, 'Invalid Razorpay webhook signature.');
      }
      const eventId = id(request.headers.get('x-razorpay-event-id'));
      const event = JSON.parse(new TextDecoder().decode(raw));
      if (!['payment.captured', 'payment.failed', 'order.paid', 'refund.processed', 'refund.failed'].includes(event.event)) return json({ received: true });
      const entity = event.payload?.payment?.entity;
      const refund = event.payload?.refund?.entity;
      await sql.begin(async tx => {
        if (event.event === 'refund.processed' || event.event === 'refund.failed') {
          const outcome = event.event === 'refund.processed' ? 'processed' : 'failed';
          const refundId = id(refund?.id);
          const [record] = await tx`select r.id, r.amount_paise, r.status, p.id as intent_id, p.provider_payment_id, p.order_id
            from desii_private.payment_refunds r join desii_private.payment_intents p on p.id = r.intent_id
            where r.provider_refund_id = ${refundId} for update of r,p`;
          if (!record) throw new RequestError(503, 'Refund ledger is not yet ready.');
          if (refund.payment_id !== record.provider_payment_id || money(refund.amount) !== money(record.amount_paise)
            || refund.status !== outcome) throw new RequestError(409, 'Refund does not match.');
          const inserted = await tx`insert into desii_private.payment_webhook_events(id,intent_id,state,received_at)
            values (${eventId},${record.intent_id},${event.event},now()) on conflict do nothing returning id`;
          if (!inserted.length || record.status === outcome || record.status === 'processed') return;
          await tx`update desii_private.payment_refunds set status=${outcome}, updated_at=now() where id=${record.id}`;
          const release = record.status === 'failed' ? 0 : money(record.amount_paise);
          const settle = outcome === 'processed' ? money(record.amount_paise) : 0;
          const [total] = await tx`update desii_private.payment_intents set
            reserved_refund_amount_paise=reserved_refund_amount_paise-${release},
            refunded_amount_paise=refunded_amount_paise+${settle},updated_at=now()
            where id=${record.intent_id} returning refunded_amount_paise,amount_paise`;
          if (Number(total.refunded_amount_paise) === Number(total.amount_paise)) {
            await tx`update desii_private.payment_intents set status='refunded' where id=${record.intent_id}`;
            await tx`update public.orders set payment_status='refunded',updated_at=now() where id=${record.order_id}`;
          }
          return;
        }
        const orderId = id(entity?.order_id);
        const [intent] = await tx`select * from desii_private.payment_intents where provider_id='razorpay' and provider_order_id=${orderId} for update`;
        if (!intent) throw new RequestError(503, 'Payment intent is not yet ready.');
        verifyPaymentMatches(intent, entity);
        const state = event.event === 'payment.failed' ? 'failed' : 'paid';
        if (state === 'paid' && (entity.status !== 'captured' || entity.captured !== true)) throw new RequestError(409, 'Payment is not captured.');
        const inserted = await tx`insert into desii_private.payment_webhook_events(id,intent_id,state,received_at)
          values (${eventId},${intent.id},${state},now()) on conflict do nothing returning id`;
        if (!inserted.length) return;
        const paymentId = id(entity.id);
        if (['paid','refunded'].includes(intent.status)) {
          if (state === 'paid' && paymentId !== intent.provider_payment_id) {
            await tx`insert into desii_private.payment_duplicate_captures(id,intent_id,provider_payment_id)
              values (${stableId(intent.id,paymentId)},${intent.id},${paymentId}) on conflict do nothing`;
          }
          return;
        }
        await tx`update desii_private.payment_intents set status=${state},provider_payment_id=${paymentId},
          verified_at=case when ${state}='paid' then now() else verified_at end,updated_at=now() where id=${intent.id}`;
      });
      return json({ received: true });
    }

    if (origin && !isAllowedOrigin(appOrigins, origin)) return json({ message: 'Origin not permitted.' }, 403);
    const uid = await verifiedUser(request);
    const input = await request.json();
    if (['createCustomerPaymentOrder', 'verifyCustomerPayment', 'requestPaymentRefund', 'reconcileOwnerPayment'].includes(input.action)) {
      credentials();
    }
    if (input.action === 'createCustomerPaymentOrder') {
      const quoteId = id(input.quoteId);
      const intentId = stableId(uid, quoteId);
      const result = await sql.begin(async tx => {
        const [quote] = await tx`select * from desii_private.quotes where id=${quoteId} and customer_uid=${uid} for update`;
        if (!quote) throw new RequestError(404, 'Quote not available.');
        let [intent] = await tx`select * from desii_private.payment_intents where id=${intentId} for update`;
        if (!intent) {
          if (quote.consumed_order_id || new Date(quote.expires_at).valueOf() <= Date.now()) throw new RequestError(409, 'Request a fresh quote.');
          [intent] = await tx`insert into desii_private.payment_intents(id,quote_id,shop_id,customer_uid,amount_paise,provider_id,status,created_at,updated_at)
            values (${intentId},${quoteId},${quote.shop_id},${uid},${quote.amount_paise},'razorpay','creating',now(),now()) returning *`;
        }
        if (intent.status === 'refunded') throw new RequestError(409, 'This payment has been refunded.');
        if (!intent.provider_order_id) {
          const receipt = intentId.slice(0,40);
          const amount = money(quote.amount_paise);
          let existing;
          try {
            existing = await findProviderOrderByReceipt({
              receipt,
              createdAt: intent.created_at,
              listOrders: params => provider('orders?' + new URLSearchParams(params)),
            });
          } catch (error) {
            if (error instanceof ProviderOrderLookupError) throw new RequestError(error.status, error.message);
            throw error;
          }
          const created = existing ?? await provider('orders', { amount, currency:'INR', receipt });
          if (created.receipt !== receipt || money(created.amount) !== amount || created.currency !== 'INR') throw new RequestError(409, 'Provider order does not match the quote.');
          const providerOrderId = id(created.id);
          const checkoutData = { key: credentials().publicKey, amount, currency:'INR', order_id:providerOrderId };
          [intent] = await tx`update desii_private.payment_intents set status='pending', provider_order_id=${providerOrderId},
            checkout_data=${tx.json(checkoutData)},updated_at=now() where id=${intentId} returning *`;
        } else if (intent.status !== 'paid') {
          // A customer can lose the Android callback after capture. Check the
          // existing provider order before asking them to pay again.
          const payments = await provider('orders/' + id(intent.provider_order_id) + '/payments');
          if (!Array.isArray(payments.items)) throw new RequestError(502, 'Razorpay payment status is unavailable. Retry the same quote.');
          const captured = payments.items.filter((payment: Record<string, unknown>) =>
            payment.status === 'captured' && payment.captured === true);
          for (const payment of captured) verifyPaymentMatches(intent, payment);
          if (captured.length > 1) throw new RequestError(409, 'More than one payment was captured. Contact the shop before retrying.');
          if (captured.length === 1) {
            [intent] = await tx`update desii_private.payment_intents set status='paid',
              provider_payment_id=${id(captured[0].id)},verified_at=now(),updated_at=now()
              where id=${intentId} returning *`;
          } else if (payments.items.some((payment: Record<string, unknown>) => payment.status === 'authorized')) {
            throw new RequestError(409, 'Your payment is awaiting capture. Check payment status again before retrying.');
          }
        }
        return { intentId, providerId:'razorpay', status:intent.status, amountPaise:money(intent.amount_paise), currency:'INR', checkoutData:intent.checkout_data };
      });
      return json(result);
    }

    if (input.action === 'verifyCustomerPayment') {
      const intentId = id(input.intentId), paymentId = id(input.providerPaymentId);
      const result = await sql.begin(async tx => {
        const [intent] = await tx`select * from desii_private.payment_intents where id=${intentId} and customer_uid=${uid} for update`;
        if (!intent?.provider_order_id || !verifyRazorpaySignature(credentials().apiSecret,
          `${intent.provider_order_id}|${paymentId}`,input.providerSignature)) throw new RequestError(401,'Invalid Razorpay payment signature.');
        const payment = await provider('payments/' + paymentId);
        verifyPaymentMatches(intent,payment);
        if (payment.id !== paymentId) throw new RequestError(409,'Payment reference does not match.');
        if (intent.status === 'refunded') return { intentId,status:'refunded',verified:false };
        if (intent.status === 'paid' && intent.provider_payment_id !== paymentId) {
          if (payment.status === 'captured' && payment.captured === true) {
            await tx`insert into desii_private.payment_duplicate_captures(id,intent_id,provider_payment_id)
              values (${stableId(intentId,paymentId)},${intentId},${paymentId}) on conflict do nothing`;
          }
          return { intentId,status:'pending',verified:false };
        }
        const status = payment.status === 'captured' && payment.captured === true ? 'paid' : payment.status === 'failed' ? 'failed' : 'pending';
        if (intent.status !== 'paid') await tx`update desii_private.payment_intents set status=${status},provider_payment_id=${paymentId},
          verified_at=case when ${status}='paid' then now() else verified_at end,updated_at=now() where id=${intentId}`;
        return { intentId,status:intent.status==='paid'?'paid':status,verified:intent.status==='paid'||status==='paid' };
      });
      return json(result);
    }

    if (input.action === 'requestPaymentRefund') {
      const intentId = id(input.intentId), key = id(input.idempotencyKey), amount = money(input.amountPaise);
      if (key.length < 10) throw new RequestError(400,'Stable refund key required.');
      const refundId = stableId(intentId,key);
      const reservation = await sql.begin(async tx => {
        const [intent] = await tx`select p.* from desii_private.payment_intents p join public.shop_members m on p.shop_id = m.shop_id
          where p.id=${intentId} and m.uid=${uid} and m.role='owner' and m.active for update of p`;
        if (!intent?.provider_payment_id) throw new RequestError(403,'Active owner access required.');
        let [refund] = await tx`select * from desii_private.payment_refunds where id=${refundId} for update`;
        if (refund && money(refund.amount_paise) !== amount) throw new RequestError(409,'Refund key used with another amount.');
        if (!refund) {
          if (intent.status !== 'paid' || amount + Number(intent.refunded_amount_paise) + Number(intent.reserved_refund_amount_paise) > money(intent.amount_paise)) {
            throw new RequestError(409,'Refund exceeds the remaining captured amount.');
          }
          [refund] = await tx`insert into desii_private.payment_refunds(id,intent_id,amount_paise,status,requested_by,created_at,updated_at)
            values (${refundId},${intentId},${amount},'reserved',${uid},now(),now()) returning *`;
          await tx`update desii_private.payment_intents set reserved_refund_amount_paise=reserved_refund_amount_paise+${amount} where id=${intentId}`;
        }
        return { paymentId:id(intent.provider_payment_id), providerRefundId:refund.provider_refund_id, status:refund.status };
      });
      if (reservation.providerRefundId) return json({ refundId,status:reservation.status });
      const refund = await provider('payments/' + reservation.paymentId + '/refund',{ amount,receipt:refundId.slice(0,40) },refundId);
      if (refund.payment_id !== reservation.paymentId || money(refund.amount) !== amount) throw new RequestError(409,'Refund does not match the request.');
      // The signed refund.processed webhook releases the reserved amount and
      // completes the ledger, including when the provider initially reports it processed.
      await sql`update desii_private.payment_refunds set provider_refund_id=${id(refund.id)},status='pending',updated_at=now()
        where id=${refundId} and provider_refund_id is null`;
      return json({ refundId,status:'pending' });
    }
    if (input.action === 'ownerPaymentLedger') {
      const shopId = id(input.shopId);
      const result = await sql.begin(async tx => {
        const [membership] = await tx`select 1 from public.shop_members where shop_id=${shopId}
          and uid=${uid} and role='owner' and active for share`;
        if (!membership) throw new RequestError(403,'Active owner access required.');
        const afterId = input.afterId == null ? null : id(input.afterId);
        const [cursor] = afterId
          ? await tx`select created_at from desii_private.payment_intents where shop_id=${shopId} and id=${afterId}`
          : [];
        if (afterId && !cursor) throw new RequestError(400,'Invalid payment cursor.');
        const cursorTime = cursor?.created_at ?? null;
        const page = await tx`select id,order_id,quote_id,provider_id,provider_order_id,provider_payment_id,
          status,amount_paise,refunded_amount_paise,reserved_refund_amount_paise,created_at,updated_at
          from desii_private.payment_intents where shop_id=${shopId}
          and (${cursorTime}::timestamptz is null or (created_at,id)<(${cursorTime}::timestamptz,${afterId}))
          order by created_at desc,id desc limit 26`;
        const payments = await Promise.all(page.slice(0,25).map(async row => {
          const refunds = await tx`select id,amount_paise,provider_refund_id,status,created_at,updated_at
            from desii_private.payment_refunds where intent_id=${row.id} order by created_at desc limit 25`;
          return { id:row.id,orderId:row.order_id,quoteId:row.quote_id,providerId:row.provider_id,
            providerOrderId:row.provider_order_id,providerPaymentId:row.provider_payment_id,status:row.status,
            amountPaise:money(row.amount_paise),currency:'INR',refundedAmountPaise:Number(row.refunded_amount_paise),
            reservedRefundAmountPaise:Number(row.reserved_refund_amount_paise),
            createdAt:instant(row.created_at),updatedAt:instant(row.updated_at),
            refunds:refunds.map(refund => ({id:refund.id,amountPaise:money(refund.amount_paise),
              providerRefundId:refund.provider_refund_id,status:refund.status,
              createdAt:instant(refund.created_at),updatedAt:instant(refund.updated_at)})) };
        }));
        return { payments, more:page.length>25, nextCursor:page.length>25 ? page[24].id : null };
      });
      return json(result);
    }
    if (input.action === 'reconcileOwnerPayment') {
      const intentId = id(input.intentId), shopId = id(input.shopId);
      const result = await sql.begin(async tx => {
        const [intent] = await tx`select p.* from desii_private.payment_intents p join public.shop_members m
          on m.shop_id=p.shop_id where p.id=${intentId} and p.shop_id=${shopId}
          and m.uid=${uid} and m.role='owner' and m.active for update of p`;
        if (!intent?.provider_order_id) throw new RequestError(403,'Active owner access and provider reference required.');
        if (intent.status === 'refunded') return { intentId,status:'refunded' };
        const response = await provider('orders/' + id(intent.provider_order_id) + '/payments');
        const captured = (response.items ?? []).filter((item: Record<string,unknown>) => item.status==='captured' && item.captured===true);
        for (const item of captured) verifyPaymentMatches(intent,item);
        if (captured.length>1 || (intent.status==='paid' && captured.length===1 && intent.provider_payment_id!==captured[0].id)) {
          for (const item of captured.filter((item: Record<string,unknown>) => item.id!==intent.provider_payment_id)) {
            const paymentId=id(item.id);
            await tx`insert into desii_private.payment_duplicate_captures(id,intent_id,provider_payment_id)
              values(${stableId(intentId,paymentId)},${intentId},${paymentId}) on conflict do nothing`;
          }
          return { intentId,status:intent.status,needsReview:true };
        }
        if (captured.length===1 && intent.status!=='paid') {
          await tx`update desii_private.payment_intents set status='paid',provider_payment_id=${id(captured[0].id)},
            verified_at=now(),updated_at=now() where id=${intentId}`;
          return { intentId,status:'paid' };
        }
        return { intentId,status:intent.status };
      });
      return json(result);
    }
    return json({ message: 'Unknown payment action.' }, 400);
  } catch (error) {
    if (error instanceof RequestError) return json({ message: error.message }, error.status);
    console.error('Desii payment request failed.');
    return json({ message: 'Payment could not be confirmed. Retry the same reference.' }, 502);
  }
});

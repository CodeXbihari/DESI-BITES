import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createRazorpayGateway } from '../src/payments/razorpayGateway.ts';
import { PaymentGatewayError } from '../src/payments/gateway.ts';

const credentials = { keyId: 'rzp_test_abc123', keySecret: 'test_key_secret_123456', webhookSecret: 'test_webhook_secret_123456' };
const payment = (overrides = {}) => ({ id: 'pay_123456', order_id: 'order_123456', amount: 12500, currency: 'INR', status: 'captured', captured: true, amount_refunded: 0, ...overrides });
const json = value => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });

test('Razorpay order creation is server-side and returns only public checkout fields', async () => {
  let request;
  const gateway = createRazorpayGateway(credentials, async (url, init) => {
    request = { url, init };
    return json({ id: 'order_123456', amount: 12500, currency: 'INR', receipt: JSON.parse(init.body).receipt });
  });
  const result = await gateway.createOrder({ amountPaise: 12500, currency: 'INR', receipt: 'ignored', idempotencyKey: 'stable_intent_key' });
  assert.match(request.url, /api\.razorpay\.com\/v1\/orders$/);
  assert.equal(JSON.parse(request.init.body).amount, 12500);
  assert.equal(JSON.parse(request.init.body).currency, 'INR');
  assert.deepEqual(result, { providerOrderId: 'order_123456', checkoutData: { key: credentials.keyId, order_id: 'order_123456', amount: 12500, currency: 'INR' } });
});

test('checkout result requires a valid server signature and captured provider status', async () => {
  let reads = 0;
  const gateway = createRazorpayGateway(credentials, async () => { reads += 1; return json(payment()); });
  const signature = createHmac('sha256', credentials.keySecret).update('order_123456|pay_123456').digest('hex');
  assert.deepEqual(await gateway.verifyClientResult({ providerOrderId: 'order_123456', providerPaymentId: 'pay_123456', providerSignature: signature }), {
    providerOrderId: 'order_123456', providerPaymentId: 'pay_123456', amountPaise: 12500, currency: 'INR', state: 'paid',
  });
  await assert.rejects(gateway.verifyClientResult({ providerOrderId: 'order_123456', providerPaymentId: 'pay_123456', providerSignature: '0'.repeat(64) }));
  assert.equal(reads, 1);
});

test('signed payment webhooks use the current provider payment state and reject tampering', async () => {
  const gateway = createRazorpayGateway(credentials, async () => json(payment()));
  const rawBody = Buffer.from(JSON.stringify({ event: 'payment.failed', payload: { payment: { entity: payment() } } }));
  const signature = createHmac('sha256', credentials.webhookSecret).update(rawBody).digest('hex');
  const result = await gateway.verifyWebhook({ rawBody, headers: { 'x-razorpay-signature': signature, 'x-razorpay-event-id': 'evt_123456' } });
  assert.equal(result.state, 'paid');
  assert.equal(result.eventId, 'evt_123456');
  await assert.rejects(gateway.verifyWebhook({ rawBody, headers: { 'x-razorpay-signature': '0'.repeat(64), 'x-razorpay-event-id': 'evt_123456' } }),
    error => error instanceof PaymentGatewayError && error.code === 'invalid_webhook');
});

test('Razorpay order reconciliation returns latest payment and refund requests carry idempotency', async () => {
  const calls = [];
  const gateway = createRazorpayGateway(credentials, async (url, init) => {
    calls.push({ url, init });
    if (url.includes('/payments/pay_123456/refund')) return json({ id: 'rfnd_123456', payment_id: 'pay_123456', amount: 5000, status: 'processed' });
    if (url.includes('/orders/order_123456/payments')) return json({ items: [{ id: 'pay_123456', created_at: 123 }] });
    return json(payment());
  });
  assert.equal((await gateway.fetchOrderPayment('order_123456')).state, 'paid');
  assert.deepEqual(await gateway.refund({ providerPaymentId: 'pay_123456', amountPaise: 5000, idempotencyKey: 'intent_123:hash_123' }),
    { providerRefundId: 'rfnd_123456', state: 'refunded' });
  const refundCall = calls.find(item => item.url.includes('/refund'));
  assert.match(refundCall.init.headers['X-Refund-Idempotency'], /^[a-f0-9]{32}$/);
  assert.equal(JSON.parse(refundCall.init.body).amount, 5000);
});

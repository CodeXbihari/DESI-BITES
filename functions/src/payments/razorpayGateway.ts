import { createHmac, timingSafeEqual, createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { HttpsError } from 'firebase-functions/v2/https';
import type { PaymentGateway, VerifiedPayment, VerifiedWebhook, GatewayCheckout } from './gateway.ts';
import { PaymentGatewayError } from './gateway.ts';

type RazorpayPayment = { id?: unknown; order_id?: unknown; amount?: unknown; amount_refunded?: unknown; currency?: unknown; status?: unknown; captured?: unknown; refund_status?: unknown; created_at?: unknown };
type RazorpayOrder = { id?: unknown; amount?: unknown; currency?: unknown; receipt?: unknown };
type RazorpayRefund = { id?: unknown; payment_id?: unknown; amount?: unknown; status?: unknown };
type RazorpayOrderPayments = { items?: RazorpayPayment[] };
type Credentials = { keyId: string; keySecret: string; webhookSecret: string };

function providerId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{4,128}$/.test(value)) throw new HttpsError('failed-precondition', `Razorpay ${label} is invalid.`);
  return value;
}
function amount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw new HttpsError('failed-precondition', 'Razorpay returned an invalid amount.');
  return value;
}
function gatewayState(payment: RazorpayPayment): VerifiedPayment['state'] {
  if (payment.status === 'captured' && payment.captured === true) {
    const total = amount(payment.amount), refunded = typeof payment.amount_refunded === 'number' ? payment.amount_refunded : 0;
    return refunded >= total ? 'refunded' : 'paid';
  }
  if (payment.status === 'refunded' || payment.refund_status === 'full') return 'refunded';
  if (payment.status === 'failed') return 'failed';
  return 'pending';
}

export function createRazorpayGateway(credentials: Credentials, fetcher: typeof fetch = fetch): PaymentGateway {
  if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(credentials.keyId) || credentials.keySecret.length < 8 || credentials.webhookSecret.length < 8) {
    throw new HttpsError('failed-precondition', 'Razorpay credentials are incomplete or invalid.');
  }
  const authorization = `Basic ${Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString('base64')}`;

  async function api<T>(path: string, method: 'GET' | 'POST', body?: Record<string, unknown>, idempotencyKey?: string): Promise<T> {
    let response: Response;
    try {
      response = await fetcher(`https://api.razorpay.com/v1${path}`, {
        method,
        headers: { Authorization: authorization, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(idempotencyKey ? { 'X-Refund-Idempotency': idempotencyKey } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(12_000),
      });
    } catch { throw new PaymentGatewayError('provider_unavailable', true); }
    let payload: unknown;
    try { payload = await response.json(); } catch { throw new PaymentGatewayError('provider_unavailable', response.status >= 500 || response.status === 429); }
    if (!response.ok) {
      if (response.status >= 500 || response.status === 429) throw new PaymentGatewayError('provider_unavailable', true);
      throw new HttpsError('failed-precondition', 'Razorpay rejected the payment request. Check the merchant configuration and payment status.');
    }
    return payload as T;
  }

  async function payment(paymentId: string): Promise<VerifiedPayment> {
    const result = await api<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`, 'GET');
    if (result.currency !== 'INR') throw new HttpsError('failed-precondition', 'Razorpay payment currency did not match INR.');
    return { providerOrderId: providerId(result.order_id, 'order reference'), providerPaymentId: providerId(result.id, 'payment reference'),
      amountPaise: amount(result.amount), currency: 'INR', state: gatewayState(result) };
  }

  return {
    providerId: 'razorpay',
    async createOrder(input): Promise<GatewayCheckout> {
      const receipt = createHash('sha256').update(input.idempotencyKey).digest('hex').slice(0, 40);
      const request = { amount: amount(input.amountPaise), currency: 'INR', receipt };
      let result: RazorpayOrder;
      try {
        result = await api<RazorpayOrder>('/orders', 'POST', request);
      } catch (error) {
        // Razorpay treats receipt as the order idempotency key. Recover the
        // first order after a concurrent duplicate or lost create response.
        if (!(error instanceof HttpsError && error.code === 'failed-precondition')) throw error;
        const query = new URLSearchParams({ receipt, count: '100' });
        const matches = await api<{ items?: RazorpayOrder[] }>(`/orders?${query.toString()}`, 'GET');
        const existing = (matches.items ?? []).filter(order => order.receipt === receipt);
        if (existing.length !== 1) throw error;
        result = existing[0];
      }
      const orderId = providerId(result.id, 'order reference');
      if (amount(result.amount) !== input.amountPaise || result.currency !== 'INR' || result.receipt !== receipt) {
        throw new HttpsError('failed-precondition', 'Razorpay order does not match the server quote.');
      }
      return { providerOrderId: orderId, checkoutData: { key: credentials.keyId, order_id: orderId, amount: input.amountPaise, currency: 'INR' } };
    },
    async verifyClientResult(input): Promise<VerifiedPayment> {
      const signature = input.providerSignature;
      if (!/^[0-9a-f]{64}$/i.test(signature)) throw new HttpsError('permission-denied', 'Razorpay payment signature is invalid.');
      const expected = createHmac('sha256', credentials.keySecret).update(`${input.providerOrderId}|${input.providerPaymentId}`).digest();
      const received = Buffer.from(signature, 'hex');
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw new HttpsError('permission-denied', 'Razorpay payment signature is invalid.');
      const verified = await payment(input.providerPaymentId);
      if (verified.providerOrderId !== input.providerOrderId) throw new HttpsError('failed-precondition', 'Razorpay payment order does not match.');
      return verified;
    },
    async verifyWebhook(input): Promise<VerifiedWebhook> {
      const header = (name: string) => {
        const value = Object.entries(input.headers).find(([key]) => key.toLowerCase() === name)?.[1];
        return Array.isArray(value) ? value[0] : value;
      };
      const signature = header('x-razorpay-signature'), eventId = header('x-razorpay-event-id');
      if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature) || typeof eventId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(eventId)) {
        throw new PaymentGatewayError('invalid_webhook', false);
      }
      const expected = createHmac('sha256', credentials.webhookSecret).update(input.rawBody).digest();
      const received = Buffer.from(signature, 'hex');
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw new PaymentGatewayError('invalid_webhook', false);
      let payload: any;
      try { payload = JSON.parse(Buffer.from(input.rawBody).toString('utf8')); }
      catch { throw new PaymentGatewayError('invalid_webhook', false); }
      const type = payload?.event;
      if (['payment.captured', 'payment.failed', 'payment.authorized', 'order.paid'].includes(type)) {
        const entity = type === 'order.paid' ? payload?.payload?.payment?.entity : payload?.payload?.payment?.entity;
        if (!entity || typeof entity !== 'object') throw new PaymentGatewayError('invalid_webhook', false);
        const verified = await payment(providerId(entity.id, 'payment reference'));
        if (verified.providerOrderId !== providerId(entity.order_id, 'order reference') || verified.amountPaise !== amount(entity.amount) || entity.currency !== 'INR') {
          throw new PaymentGatewayError('invalid_webhook', false);
        }
        // Treat the API's current payment state as authoritative. Webhook event
        // ordering can be delayed, and a stale failed event must not override a
        // payment that has since been captured.
        return { ...verified, eventId };
      }
      if (type === 'refund.processed') {
        const refund = payload?.payload?.refund?.entity as RazorpayRefund | undefined;
        if (!refund || refund.status !== 'processed') throw new PaymentGatewayError('invalid_webhook', false);
        const verified = await payment(providerId(refund.payment_id, 'refund payment reference'));
        return { ...verified, eventId, providerRefundId: providerId(refund.id, 'refund reference'),
          refundAmountPaise: amount(refund.amount), state: 'pending' };
      }
      throw new PaymentGatewayError('invalid_webhook', false);
    },
    fetchPayment: payment,
    async fetchOrderPayment(orderId) {
      const result = await api<RazorpayOrderPayments>(`/orders/${encodeURIComponent(orderId)}/payments`, 'GET');
      const candidates = (result.items ?? []).filter(item => typeof item.id === 'string').sort((a, b) => Number(b.created_at ?? 0) - Number(a.created_at ?? 0));
      if (!candidates.length) return null;
      const latest = await payment(providerId(candidates[0].id, 'payment reference'));
      if (latest.providerOrderId !== orderId) throw new HttpsError('failed-precondition', 'Razorpay returned a payment for a different order.');
      return latest;
    },
    async fetchRefund(refundId) {
      const result = await api<RazorpayRefund>(`/refunds/${encodeURIComponent(refundId)}`, 'GET');
      return { providerRefundId: providerId(result.id, 'refund reference'), amountPaise: amount(result.amount),
        state: result.status === 'processed' ? 'refunded' : result.status === 'failed' ? 'failed' : 'pending' };
    },
    async refund(input) {
      const receiptKey = createHash('sha256').update(input.idempotencyKey).digest('hex').slice(0, 32);
      const result = await api<RazorpayRefund>(`/payments/${encodeURIComponent(input.providerPaymentId)}/refund`, 'POST',
        { amount: amount(input.amountPaise), receipt: receiptKey }, receiptKey);
      const state = result.status === 'processed' ? 'refunded' : result.status === 'failed' ? 'failed' : 'pending';
      return { providerRefundId: providerId(result.id, 'refund reference'), state };
    },
  };
}

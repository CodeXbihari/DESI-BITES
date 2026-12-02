import type { Entity, Order } from '../backend/types';
import type { Repositories } from '../backend/repositories';
import type { OrderSubmission as BaseSubmission, ConfirmationSubmission } from '../../functions/src/domain/submission';
import type { Coordinates } from '../features/maps/coordinates';
import type { TrustedDemoQuote } from '../../functions/src/domain/quote';
import { exact, id, instant, integer, text, validateOrder } from '../backend/validation.ts';

export type QuoteReview = Pick<TrustedDemoQuote, 'policyId' | 'expiresAt'> & { quoteId: string } &
  Pick<Order, 'items' | 'currency' | 'fulfillment' | 'addressSnapshot' | 'subtotalPaise' | 'discountPaise' | 'deliveryFeePaise' | 'totalPaise'> &
  Pick<Partial<Order>, 'estimatedPickupAt' | 'pickupStatus'>;
export type OrderSubmission = BaseSubmission & { deliveryDestination?: Coordinates };
export type { ConfirmationSubmission };
export interface PaymentCheckout {
  intentId: string; providerId: string; amountPaise: number; currency: 'INR'; status: 'creating' | 'pending' | 'failed' | 'paid';
  checkoutData: Record<string, string | number | boolean>;
}
export interface PaymentVerification { intentId: string; status: 'pending' | 'paid' | 'failed' | 'refunded'; verified: boolean }
export interface CustomerOrderApi {
  uid: string;
  /** Production confirmation is gated on a real, configured payment provider. */
  paymentRequired: boolean;
  cashOnDeliveryEnabled: boolean;
  quote(input: OrderSubmission): Promise<QuoteReview>;
  confirm(input: ConfirmationSubmission): Promise<Entity<Order>>;
  confirmCashOnDelivery(input: ConfirmationSubmission): Promise<Entity<Order>>;
  get(orderId: string): Promise<Entity<Order>>;
  history(afterId?: string): Promise<Entity<Order>[]>;
  createPaymentOrder(quoteId: string): Promise<PaymentCheckout>;
  verifyPaymentResult(input: { intentId: string; providerPaymentId: string; providerSignature: string }): Promise<PaymentVerification>;
  newKey(quoteId: string): string;
}
export function validateQuoteReview(value: unknown, uid: string, shopId: string): QuoteReview {
  const raw = value as Record<string, unknown>;
  const q = exact(value, ['quoteId', 'policyId', 'expiresAt', 'items', 'currency', 'fulfillment', 'addressSnapshot',
    ...(Object.hasOwn(raw, 'estimatedPickupAt') ? ['estimatedPickupAt'] : []), ...(Object.hasOwn(raw, 'pickupStatus') ? ['pickupStatus'] : []),
    'subtotalPaise', 'discountPaise', 'deliveryFeePaise', 'totalPaise']);
  id(q.quoteId); text(q.policyId, 1, 100); instant(q.expiresAt);
  const { quoteId: _id, policyId: _policy, expiresAt: _expires, ...snapshot } = q;
  validateOrder({ ...snapshot, ...(q.pickupStatus ? { pickupStatus: q.pickupStatus } : {}), ...(q.estimatedPickupAt ? { estimatedPickupAt: q.estimatedPickupAt } : {}), customerUid: uid, shopId, status: 'placed', statusVersion: 1,
    payment: { status: 'unpaid' }, createdAt: { seconds: 0, nanoseconds: 0 }, updatedAt: { seconds: 0, nanoseconds: 0 } });
  return JSON.parse(JSON.stringify(q)) as QuoteReview;
}
export function validateCustomerOrder(value: unknown, uid: string): Entity<Order> {
  const entity = exact(value, ['id', 'data']); id(entity.id); validateOrder(entity.data);
  if ((entity.data as Order).customerUid !== uid) throw new Error('Order identity mismatch.');
  return entity as unknown as Entity<Order>;
}
function validatePaymentCheckout(value: unknown): PaymentCheckout {
  const raw = exact(value, ['intentId', 'providerId', 'amountPaise', 'currency', 'status', 'checkoutData']);
  id(raw.intentId); text(raw.providerId, 1, 64); integer(raw.amountPaise, 1);
  if (raw.currency !== 'INR') throw new Error('Unsupported payment currency.');
  if (!['creating', 'pending', 'failed', 'paid'].includes(raw.status as string)) throw new Error('Invalid payment order state.');
  const checkoutData = raw.checkoutData as Record<string, unknown>;
  if (!checkoutData || typeof checkoutData !== 'object' || Array.isArray(checkoutData) || Object.keys(checkoutData).length > 32) throw new Error('Invalid payment checkout data.');
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, item] of Object.entries(checkoutData)) {
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(key) || /secret|private|webhook|authorization|credential|access.?token/i.test(key)) throw new Error('Unsafe payment checkout data.');
    if (typeof item === 'string' && item.length <= 2048 || typeof item === 'boolean' || typeof item === 'number' && Number.isFinite(item)) clean[key] = item as string | number | boolean;
    else throw new Error('Invalid payment checkout value.');
  }
  if (!Object.keys(clean).length) throw new Error('Payment checkout data is empty.');
  return { intentId: raw.intentId as string, providerId: raw.providerId as string, amountPaise: raw.amountPaise as number, currency: 'INR', status: raw.status as PaymentCheckout['status'], checkoutData: clean };
}
function validatePaymentVerification(value: unknown): PaymentVerification {
  const raw = exact(value, ['intentId', 'status', 'verified']); id(raw.intentId);
  if (!['pending', 'paid', 'failed', 'refunded'].includes(raw.status as string) || typeof raw.verified !== 'boolean' || raw.verified !== (raw.status === 'paid')) throw new Error('Invalid payment status response.');
  return raw as unknown as PaymentVerification;
}
export function createCustomerOrderApi(uid: string, getUid: () => string | null,
  repository: Pick<Repositories, 'kind' | 'orders'>,
  call: (name: 'createCustomerQuote' | 'confirmCustomerOrder' | 'confirmCustomerCodOrder' | 'getCustomerOrder' | 'createCustomerPaymentOrder' | 'verifyCustomerPayment', data: unknown) => Promise<unknown>,
  newKey: (quoteId: string) => string, shopId = 'demo-desi-bites', cashOnDeliveryEnabled = false): CustomerOrderApi {
  const identity = () => { if (!['emulator', 'production'].includes(repository.kind) || getUid() !== uid) throw new Error('A matching authenticated Firebase session is required.'); };
  async function request(name: Parameters<typeof call>[0], data: unknown) { identity(); const result = await call(name, data); identity(); return result; }
  return { uid, paymentRequired: repository.kind === 'production', cashOnDeliveryEnabled: repository.kind === 'production' && cashOnDeliveryEnabled, newKey,
    async quote(input) { return validateQuoteReview(await request('createCustomerQuote', input), uid, input.shopId); },
    async confirm(input) { return validateCustomerOrder(await request('confirmCustomerOrder', input), uid); },
    async confirmCashOnDelivery(input) {
      identity();
      if (repository.kind !== 'production') throw new Error('Cash on delivery is unavailable for this backend.');
      return validateCustomerOrder(await request('confirmCustomerCodOrder', input), uid);
    },
    async get(orderId) { return validateCustomerOrder(await request('getCustomerOrder', { orderId: id(orderId) }), uid); },
    async createPaymentOrder(quoteId) {
      identity(); if (repository.kind !== 'production') throw new Error('Online payments are only available through the production gateway.');
      return validatePaymentCheckout(await request('createCustomerPaymentOrder', { quoteId: id(quoteId) }));
    },
    async verifyPaymentResult(input) {
      identity(); if (repository.kind !== 'production') throw new Error('Online payments are only available through the production gateway.');
      return validatePaymentVerification(await request('verifyCustomerPayment', {
        intentId: id(input.intentId), providerPaymentId: id(input.providerPaymentId), providerSignature: text(input.providerSignature, 8, 2048),
      }));
    },
    async history(afterId) {
      identity(); const list = await repository.orders.mine(shopId, { limit: 20, ...(afterId ? { afterId } : {}) }); identity();
      return list.map(item => validateCustomerOrder(item, uid));
    },
  };
}

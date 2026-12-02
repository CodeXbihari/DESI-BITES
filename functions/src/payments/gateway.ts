import { createRazorpayGateway } from './razorpayGateway.ts';

export interface GatewayCheckout { providerOrderId: string; checkoutData: Record<string, string | number | boolean> }
export type GatewayState = 'pending' | 'paid' | 'failed' | 'refunded';
export interface VerifiedPayment { providerOrderId: string; providerPaymentId: string; amountPaise: number; currency: 'INR'; state: GatewayState }
export interface VerifiedWebhook extends VerifiedPayment { eventId: string; providerRefundId?: string; refundAmountPaise?: number }
export interface PaymentGateway {
  readonly providerId: string;
  createOrder(input: { amountPaise: number; currency: 'INR'; receipt: string; idempotencyKey: string }): Promise<GatewayCheckout>;
  verifyClientResult(input: { providerOrderId: string; providerPaymentId: string; providerSignature: string }): Promise<VerifiedPayment>;
  verifyWebhook(input: { rawBody: Uint8Array; headers: Record<string, string | string[] | undefined> }): Promise<VerifiedWebhook>;
  fetchPayment(providerPaymentId: string): Promise<VerifiedPayment>;
  fetchOrderPayment(providerOrderId: string): Promise<VerifiedPayment | null>;
  fetchRefund(providerRefundId: string): Promise<{ providerRefundId: string; amountPaise: number; state: 'pending' | 'refunded' | 'failed' }>;
  refund(input: { providerPaymentId: string; amountPaise: number; idempotencyKey: string }): Promise<{ providerRefundId: string; state: 'pending' | 'refunded' | 'failed' }>;
}

/** Provider adapters should use this to distinguish an invalid signature
 * (permanent client error) from a temporary verification outage (retryable). */
export class PaymentGatewayError extends Error {
  readonly code: 'invalid_webhook' | 'provider_unavailable';
  readonly retryable: boolean;
  constructor(code: 'invalid_webhook' | 'provider_unavailable', retryable: boolean) {
    super(code);
    this.name = 'PaymentGatewayError';
    this.code = code;
    this.retryable = retryable;
  }
}

// The owner selected Razorpay. Calls remain disabled until all three values are
// supplied through Firebase Functions Secret Manager at runtime.
export function configuredPaymentGateway(credentials?: { keyId?: string; keySecret?: string; webhookSecret?: string }): PaymentGateway | null {
  if (!credentials?.keyId || !credentials.keySecret || !credentials.webhookSecret) return null;
  return createRazorpayGateway({ keyId: credentials.keyId, keySecret: credentials.keySecret, webhookSecret: credentials.webhookSecret });
}

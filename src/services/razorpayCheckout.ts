import type { PaymentCheckout } from './customerOrders';

export interface RazorpayCheckoutResult { providerPaymentId: string; providerSignature: string }

/** Platform-specific Web/Android modules replace this fail-closed fallback. */
export async function openRazorpayCheckout(_checkout: PaymentCheckout): Promise<RazorpayCheckoutResult> {
  throw new Error('Razorpay checkout is available in the configured Web or Android production build.');
}

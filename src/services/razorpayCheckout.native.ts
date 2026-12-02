import RazorpayCheckout from 'react-native-razorpay';
import type { PaymentCheckout } from './customerOrders';
import type { RazorpayCheckoutResult } from './razorpayCheckout';

type NativePaymentResponse = { razorpay_payment_id?: unknown; razorpay_signature?: unknown };

export async function openRazorpayCheckout(checkout: PaymentCheckout): Promise<RazorpayCheckoutResult> {
  if (checkout.providerId !== 'razorpay') throw new Error('Payment provider does not match Razorpay checkout.');
  let result: NativePaymentResponse;
  try {
    result = await RazorpayCheckout.open({ ...checkout.checkoutData, name: 'Desi Bites', description: 'Online order payment' });
  } catch {
    throw new Error('Checkout was closed or payment did not complete. You can retry the same quote.');
  }
  if (typeof result.razorpay_payment_id !== 'string' || typeof result.razorpay_signature !== 'string') {
    throw new Error('Razorpay returned incomplete payment details. Check payment status before retrying.');
  }
  return { providerPaymentId: result.razorpay_payment_id, providerSignature: result.razorpay_signature };
}

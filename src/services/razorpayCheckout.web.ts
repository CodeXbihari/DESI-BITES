import type { PaymentCheckout } from './customerOrders';
import type { RazorpayCheckoutResult } from './razorpayCheckout';

type CheckoutResponse = { razorpay_payment_id?: unknown; razorpay_signature?: unknown };
type RazorpayInstance = { open(): void };
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;
declare global { interface Window { Razorpay?: RazorpayConstructor } }

function loadCheckoutScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>('script[data-razorpay-checkout="true"]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.dataset.razorpayCheckout = 'true';
      document.head.appendChild(script);
    }
    script.addEventListener('load', () => window.Razorpay ? resolve() : reject(new Error('Razorpay checkout did not initialize.')), { once: true });
    script.addEventListener('error', () => reject(new Error('Online checkout could not be loaded. Check your connection and try again.')), { once: true });
  });
}

export async function openRazorpayCheckout(checkout: PaymentCheckout): Promise<RazorpayCheckoutResult> {
  if (typeof window === 'undefined') throw new Error('Razorpay Web checkout is unavailable.');
  await loadCheckoutScript();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error('Razorpay checkout did not initialize.');
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = (result: RazorpayCheckoutResult) => { if (!finished) { finished = true; resolve(result); } };
    const fail = (message: string) => { if (!finished) { finished = true; reject(new Error(message)); } };
    const options = {
      ...checkout.checkoutData,
      name: 'Desi Bites',
      description: 'Online order payment',
      handler: (response: CheckoutResponse) => {
        if (typeof response.razorpay_payment_id !== 'string' || typeof response.razorpay_signature !== 'string') {
          fail('Razorpay returned incomplete payment details. Check payment status before retrying.'); return;
        }
        finish({ providerPaymentId: response.razorpay_payment_id, providerSignature: response.razorpay_signature });
      },
      modal: { ondismiss: () => fail('Checkout was closed. You can retry the same quote.') },
    };
    try { new Razorpay(options).open(); }
    catch { fail('Online checkout could not be opened. Retry the same quote.'); }
  });
}

import type { PaymentCheckout } from './customerOrders';
import type { RazorpayCheckoutResult } from './razorpayCheckout';

type CheckoutResponse = { razorpay_payment_id?: unknown; razorpay_signature?: unknown };
type RazorpayInstance = { open(): void };
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;
declare global { interface Window { Razorpay?: RazorpayConstructor } }

let checkoutScriptLoad: Promise<void> | undefined;

function loadCheckoutScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (checkoutScriptLoad) return checkoutScriptLoad;

  const script = document.createElement('script');
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.async = true;

  checkoutScriptLoad = new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => complete('Online checkout timed out. Try again.'), 15_000);

    function complete(error?: string) {
      window.clearTimeout(timeout);
      script.onload = null;
      script.onerror = null;
      if (error) reject(new Error(error));
      else resolve();
    }

    script.onload = () => complete(window.Razorpay ? undefined : 'Razorpay checkout did not initialize.');
    script.onerror = () => complete('Online checkout could not be loaded. Check your connection and try again.');
    document.head.appendChild(script);
  }).catch(error => {
    script.remove();
    checkoutScriptLoad = undefined;
    throw error;
  });

  return checkoutScriptLoad;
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

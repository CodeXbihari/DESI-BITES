import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRazorpayCheckout } from '../src/services/razorpayCheckout.web.ts';

test('Web checkout retries a failed download and shares the next script load', async () => {
  const scripts = [];
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  globalThis.window = { setTimeout, clearTimeout };
  globalThis.document = {
    createElement: () => ({ remove() { this.removed = true; } }),
    head: { appendChild: script => { scripts.push(script); } },
  };
  const order = { providerId: 'razorpay', checkoutData: {} };

  try {
    const first = openRazorpayCheckout(order);
    scripts[0].onerror();
    await assert.rejects(first, /could not be loaded/);
    assert.equal(scripts[0].removed, true);

    const retry = openRazorpayCheckout(order);
    const concurrent = openRazorpayCheckout(order);
    assert.equal(scripts.length, 2);
    globalThis.window.Razorpay = class {
      constructor(options) { this.options = options; }
      open() { this.options.handler({ razorpay_payment_id: 'payment-id', razorpay_signature: 'signature' }); }
    };
    scripts[1].onload();
    for (const result of await Promise.all([retry, concurrent])) {
      assert.deepEqual(result, { providerPaymentId: 'payment-id', providerSignature: 'signature' });
    }
  } finally {
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
  }
});

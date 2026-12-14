import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { verifyRazorpaySignature } from '../supabase/functions/desii-razorpay/signatures.mjs';

const fixtures = JSON.parse(readFileSync(new URL('./fixtures/razorpayWebhookLifecycle.json', import.meta.url), 'utf8'));

test('synthetic payment lifecycle fixtures match the subscribed webhook entity contracts', () => {
  assert.match(fixtures.notice, /Synthetic local test fixtures only/);
  const eventIds = new Set();
  for (const item of fixtures.events) {
    assert.match(item.eventId, /^evt_synth_[a-z0-9_]+$/);
    assert.equal(eventIds.has(item.eventId), false);
    eventIds.add(item.eventId);
    assert.equal(item.body.entity, 'event');
    assert.equal(typeof item.body.event, 'string');
    assert.ok(item.body.payload);
    const payment = item.body.payload.payment?.entity;
    const refund = item.body.payload.refund?.entity;
    if (payment) {
      assert.match(payment.id, /^pay_synth_/);
      assert.match(payment.order_id, /^order_synth_/);
      assert.equal(payment.amount, fixtures.amountPaise);
      assert.equal(payment.currency, fixtures.currency);
    } else {
      assert.match(refund.id, /^rfnd_synth_/);
      assert.match(refund.payment_id, /^pay_synth_/);
      assert.equal(refund.currency, fixtures.currency);
    }
  }
  for (const delivery of fixtures.deliveryScenarios) {
    if (delivery.providerWebhookExpected === false) assert.equal(delivery.eventId, undefined);
    else assert.equal(eventIds.has(delivery.eventId), true);
  }
  assert.equal(fixtures.deliveryScenarios.find(item => item.scenario.startsWith('customer cancelled')).providerWebhookExpected, false);
});

test('synthetic webhook signatures bind exact raw request bytes and reject tampering', () => {
  const fixtureSecret = 'local-only-razorpay-fixture-secret';
  for (const item of fixtures.events) {
    const raw = Buffer.from(JSON.stringify(item.body));
    const signature = createHmac('sha256', fixtureSecret).update(raw).digest('hex');
    assert.equal(verifyRazorpaySignature(fixtureSecret, raw, signature), true, item.scenario);
    assert.equal(verifyRazorpaySignature(fixtureSecret, Buffer.concat([raw, Buffer.from(' ')]), signature), false, item.scenario);
  }
});

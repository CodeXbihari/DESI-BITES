import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNotificationOpen, publishNotificationOpen, subscribeNotificationOpens } from '../src/services/notificationOpen.ts';

test('notification taps accept scoped customer, owner and staff order targets', () => {
  assert.deepEqual(parseNotificationOpen({ eventId: 'event-1', audience: 'customer', orderId: 'order_1' }),
    { eventId: 'event-1', audience: 'customer', orderId: 'order_1' });
  assert.deepEqual(parseNotificationOpen({ eventId: 'event-2', audience: 'owner', orderId: 'order_2' }),
    { eventId: 'event-2', audience: 'owner', orderId: 'order_2' });
  for (const value of [null, {}, { eventId: 'x', audience: 'service', orderId: 'order' },
    { eventId: 'event', audience: 'staff', orderId: '../private' }]) assert.equal(parseNotificationOpen(value), null);
});

test('notification taps queue until navigation subscribes and deduplicate repeated opens', () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const target = { eventId: `event-${suffix}`, audience: 'staff', orderId: `order-${suffix}` };
  assert.equal(publishNotificationOpen(target), true);
  assert.equal(publishNotificationOpen(target), false);
  const received = [];
  const stop = subscribeNotificationOpens(value => received.push(value));
  stop();
  assert.deepEqual(received, [target]);
});

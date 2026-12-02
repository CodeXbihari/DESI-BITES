import test from 'node:test';
import assert from 'node:assert/strict';
import { subscribeToShopOrders } from '../src/backend/supabase/client.ts';

test('subscribes authenticated shop events, ignores GPS spam for order history and cleans up', async () => {
  const events = new Map();
  const steps = [];
  let callback, refreshes = 0;
  const channel = {
    on(_type, config, next) { events.set(config.event, { config, next }); return this; },
    subscribe(fn) { steps.push('subscribe'); callback = fn; return this; },
  };
  const client = {
    realtime: { setAuth: async (...args) => { assert.equal(args.length, 0); steps.push('auth'); } },
    channel(name) { assert.match(name, /^shop-orders-desi-bites-cafe-\d+$/); return channel; },
    async removeChannel(value) { assert.equal(value, channel); steps.push('remove'); },
  };
  const close = subscribeToShopOrders(client, 'desi-bites-cafe', () => refreshes++, assert.fail);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(steps, ['auth', 'subscribe']);
  assert.equal(events.get('INSERT').config.filter, 'shop_id=eq.desi-bites-cafe');
  assert.equal(events.get('UPDATE').config.table, 'order_change_events');
  callback('SUBSCRIBED');
  events.get('INSERT').next({ new: { kind: 'assignment' } });
  events.get('UPDATE').next({ new: { kind: 'order' } });
  events.get('UPDATE').next({ new: { kind: 'location' } });
  assert.equal(refreshes, 3);
  close();
  callback('SUBSCRIBED');
  events.get('INSERT').next({ new: { kind: 'assignment' } });
  assert.equal(refreshes, 3);
  assert.deepEqual(steps, ['auth', 'subscribe', 'remove']);
});

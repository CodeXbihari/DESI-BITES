import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';

const env = parseEnv(readFileSync('.env.staging', 'utf8'));
const DEMO_PROJECT = 'wfjsjsmbesykvvbcsqft';
if (env.EXPO_PUBLIC_DESII_ENVIRONMENT !== 'staging'
  || env.EXPO_PUBLIC_SUPABASE_URL !== `https://${DEMO_PROJECT}.supabase.co`) {
  throw Error('Quote verification is restricted to the approved staging project.');
}
const credentials = JSON.parse(readFileSync('.env.staging.demo-accounts.json', 'utf8'));
if (credentials.project !== DEMO_PROJECT) throw Error('Staging test credentials required.');
const account = credentials.accounts.find(value => value.id === 'customer1');
if (!account) throw Error('Staging customer test identity is missing.');

const client = createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } });
const checks = [];
function assert(condition, message = 'Check failed.') { if (!condition) throw Error(message); }
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
function record(name, fn) {
  return pause(1100).then(fn).then(() => checks.push({ name, passed: true }), error => checks.push({ name, passed: false,
    reason: error instanceof Error ? error.message.slice(0, 240) : 'check failed' }));
}
async function main() {
  const login = await client.auth.signInWithPassword({ email: account.email, password: account.password });
  if (login.error || !login.data.session) throw Error('Staging customer session could not be established.');
  try {
    const pickup = await client.rpc('desii_create_quote', {
      target_shop: 'qa3-restaurant', requested_items: [{ menuItemId: 'qa3-item-1', quantity: 1 }],
      fulfillment: 'pickup', address_id: null, pickup_at: null,
    });
    await record('available published item creates authenticated pickup quote', async () => {
      assert(!pickup.error && pickup.data?.fulfillment === 'pickup' && Number(pickup.data?.totalPaise) === 6000);
    });
    await record('unavailable menu item cannot be quoted', async () => {
      const result = await client.rpc('desii_create_quote', {
        target_shop: 'qa3-restaurant', requested_items: [{ menuItemId: 'qa3-item-4', quantity: 1 }],
        fulfillment: 'pickup', address_id: null, pickup_at: null,
      });
      assert(!!result.error);
    });
    await record('duplicate menu item lines are rejected by quote validation', async () => {
      const result = await client.rpc('desii_create_quote', {
        target_shop: 'qa3-restaurant', requested_items: [
          { menuItemId: 'qa3-item-1', quantity: 1 }, { menuItemId: 'qa3-item-1', quantity: 1 },
        ],
        fulfillment: 'pickup', address_id: null, pickup_at: null,
      });
      assert(!!result.error);
    });
    await record('in-radius delivery quote applies zero fee and ₹200 minimum', async () => {
      const result = await client.rpc('desii_create_quote_with_destination', {
        target_shop: 'qa3-restaurant', requested_items: [{ menuItemId: 'qa3-item-1', quantity: 4 }],
        address_id: 'qa3-address-a', destination_latitude: 12.916906491090993,
        destination_longitude: 77.51384859428826,
      });
      assert(!result.error, result.error ? `${result.error.code}: ${result.error.message}` : 'delivery quote failed');
      assert(result.data?.fulfillment === 'delivery'
        && Number(result.data?.subtotalPaise) === 24000
        && Number(result.data?.deliveryFeePaise) === 0
        && Number(result.data?.totalPaise) === 24000);
    });
    await record('delivery below minimum is rejected', async () => {
      const result = await client.rpc('desii_create_quote_with_destination', {
        target_shop: 'qa3-restaurant', requested_items: [{ menuItemId: 'qa3-item-1', quantity: 3 }],
        address_id: 'qa3-address-a', destination_latitude: 12.916906491090993,
        destination_longitude: 77.51384859428826,
      });
      assert(!!result.error);
    });
    await record('delivery outside 3 km is rejected', async () => {
      const result = await client.rpc('desii_create_quote_with_destination', {
        target_shop: 'qa3-restaurant', requested_items: [{ menuItemId: 'qa3-item-1', quantity: 4 }],
        address_id: 'qa3-address-a', destination_latitude: 12.97,
        destination_longitude: 77.51384859428826,
      });
      assert(!!result.error);
    });
  } finally {
    await client.auth.signOut({ scope: 'local' });
  }
  console.log(JSON.stringify({ project: DEMO_PROJECT, passed: checks.filter(x => x.passed).length,
    failed: checks.filter(x => !x.passed).length, checks, ordersCreated: 0, paymentsAttempted: 0 }));
  if (checks.some(x => !x.passed)) process.exitCode = 1;
}
await main();

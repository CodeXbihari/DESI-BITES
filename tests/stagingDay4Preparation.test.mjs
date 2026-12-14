import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const seedOperation = readFileSync('supabase/seeds/day3-synthetic.sql', 'utf8');
const enableOperation = readFileSync('supabase/operations/staging-day4-enable-synthetic-shop.sql', 'utf8');
const enableScript = readFileSync('scripts/enable-staging-day4-shop.mjs', 'utf8');
const quoteScript = readFileSync('scripts/verify-staging-day4-quotes.mjs', 'utf8');
const expiryScript = readFileSync('scripts/verify-staging-natural-session-expiry.mjs', 'utf8');
const demoRlsScript = readFileSync('scripts/verify-staging-demo.mjs', 'utf8');

test('synthetic catalog seed is idempotent and does not activate staged ordering by itself', () => {
  assert.match(seedOperation, /on conflict do nothing/i);
  assert.match(seedOperation, /on conflict\(shop_id,id\) do update/i);
  assert.match(seedOperation, /Synthetic Day 3 Restaurant/);
  assert.match(seedOperation, /qa3-item-/);
  assert.match(seedOperation, /accepts_orders,delivery_enabled\)\s*values\([^;]*false,false/is);
  assert.doesNotMatch(seedOperation, /auth\.users|payment_intents|orders\s*\(/i);
});

test('Day 4 availability operation is pinned to one synthetic staging shop and the approved terms', () => {
  assert.match(enableScript, /wfjsjsmbesykvvbcsqft/);
  assert.match(enableScript, /Only the approved staging project is accepted\. Production is rejected/);
  assert.match(enableOperation, /id = 'qa3-restaurant'/);
  assert.match(enableOperation, /name = 'Synthetic Day 3 Restaurant'/);
  assert.match(enableOperation, /delivery_radius_meters = 3000/);
  assert.match(enableOperation, /delivery_minimum_paise = 20000/);
  assert.match(enableOperation, /delivery_fee_paise = 0/);
});

test('availability operation refuses production before any hosted command', () => {
  const result = spawnSync(process.execPath, ['--experimental-strip-types',
    'scripts/enable-staging-day4-shop.mjs', 'cxqulxxpaorglpwowaoq', '--apply-staging'],
  { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Only the approved staging project is accepted/);
});

test('real quote verification waits for backend rate limit and never creates orders or payments', () => {
  assert.match(quoteScript, /desii_create_quote_with_destination/);
  assert.match(quoteScript, /pause\(1100\)/);
  assert.match(quoteScript, /ordersCreated: 0, paymentsAttempted: 0/);
  assert.doesNotMatch(quoteScript, /\.from\(['"]orders['"]\)\.insert|RAZORPAY|payment_intent/i);
});

test('direct order RLS probe uses a nonexistent shop so a policy regression cannot create a test order', () => {
  assert.match(demoRlsScript, /shop_id:\`qa3-forbidden-shop-\$\{randomUUID\(\)\}\`/);
  assert.match(demoRlsScript, /result\.error\?\.code==='42501'/);
});

test('natural expiry check observes signed exp and checks protected rows before and after refresh', () => {
  assert.match(expiryScript, /jwtPayload\.exp/);
  assert.match(expiryScript, /client\.auth\.getUser\(initial\.access_token\)/);
  assert.match(expiryScript, /expiredAuthRejected/);
  assert.match(expiryScript, /expired\.visibleRows === 0/);
  assert.match(expiryScript, /postExpiryClockSkewMarginMs = 120_000/);
  assert.match(expiryScript, /accepted\.visibleRows !== 1/);
  assert.doesNotMatch(expiryScript, /console\.log\([^\n]*(access_token|refresh_token)/i);
});

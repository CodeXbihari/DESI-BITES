import test from 'node:test';
import assert from 'node:assert/strict';
import { createStaffApiForSession } from '../src/features/staff/staffApi.web.ts';
import { staffPaymentStatusLabel } from '../src/features/staff/staffContracts.ts';

test('delivery dashboard payment labels reflect trusted server payment states', () => {
  assert.deepEqual(['unpaid', 'pending', 'paid', 'failed', 'refunded'].map(staffPaymentStatusLabel),
    ['Unpaid', 'Payment pending', 'Paid', 'Payment failed', 'Refunded']);
});

test('staff API binds every delivery operation to the current Firebase identity and shop', async () => {
  let uid = 'staff-a'; const calls = [];
  const api = createStaffApiForSession(uid, () => uid, async input => { calls.push(input); return {}; });
  await api.access(); await api.orders(); await api.status('order-a', 1, 'accepted');
  assert.deepEqual(calls.map(call => call.op), ['access', 'orders', 'status']);
  assert.ok(calls.every(call => call.shopId === 'demo-desi-bites'));
  uid = 'staff-b';
  await assert.rejects(api.status('order-a', 1, 'accepted'), /sign-in changed/i);
});

test('staff API refuses to bind an account to a different Firebase UID', () => {
  assert.throws(() => createStaffApiForSession('staff-a', () => 'staff-b', async () => ({})), /identity differs/i);
});

test('owner staff grant sends the agent email for server-side verified identity lookup', async () => {
  const calls = [];
  const api = createStaffApiForSession('owner-a', () => 'owner-a', async input => { calls.push(input); return {}; });
  await api.upsert('agent@example.invalid', 'Agent Name', true);
  assert.deepEqual(calls[0], { shopId: 'demo-desi-bites', op: 'upsertStaff', staffEmail: 'agent@example.invalid', displayName: 'Agent Name', active: true });
});

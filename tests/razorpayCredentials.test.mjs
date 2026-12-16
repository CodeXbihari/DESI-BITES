import test from 'node:test';
import assert from 'node:assert/strict';
import { razorpayKeyMatchesProject } from '../supabase/functions/_shared/razorpayCredentials.ts';

const productionUrl = 'https://cxqulxxpaorglpwowaoq.supabase.co';
const stagingUrl = 'https://wfjsjsmbesykvvbcsqft.supabase.co';

test('production accepts only Razorpay live key IDs', () => {
  assert.equal(razorpayKeyMatchesProject(productionUrl, 'rzp_live_example'), true);
  assert.equal(razorpayKeyMatchesProject(productionUrl, 'rzp_test_example'), false);
});

test('staging accepts only Razorpay test key IDs', () => {
  assert.equal(razorpayKeyMatchesProject(stagingUrl, 'rzp_test_example'), true);
  assert.equal(razorpayKeyMatchesProject(stagingUrl, 'rzp_live_example'), false);
});

test('unknown projects and missing key IDs fail closed', () => {
  assert.equal(razorpayKeyMatchesProject('https://unknown.supabase.co', 'rzp_live_example'), false);
  assert.equal(razorpayKeyMatchesProject(undefined, 'rzp_test_example'), false);
  assert.equal(razorpayKeyMatchesProject(stagingUrl, undefined), false);
});

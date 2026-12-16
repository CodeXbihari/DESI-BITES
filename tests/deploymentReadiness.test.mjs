import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

function inspect(extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !name.startsWith('EXPO_PUBLIC_') && !name.startsWith('DESII_')));
  const result = spawnSync(process.execPath, ['scripts/check-deployment-readiness.mjs'], {
    cwd: new URL('../', import.meta.url), env: { ...env, ...extra }, encoding: 'utf8',
  });
  return { status: result.status, output: result.stdout, data: JSON.parse(result.stdout) };
}
const check = (data, name) => data.checks.find(item => item.check === name).status;

test('missing deployment configuration fails closed', () => {
  const { status, data } = inspect();
  assert.equal(status, 1);
  assert.equal(data.ready, false);
  assert.equal(check(data, 'explicit_environment'), 'BLOCKED');
  assert.equal(check(data, 'supabase_project'), 'BLOCKED');
});

test('staging cannot use the production project', () => {
  const { data } = inspect({ DESII_DEPLOYMENT_ENV: 'staging',
    DESII_STAGING_PROJECT_REF: 'cxqulxxpaorglpwowaoq',
    EXPO_PUBLIC_SUPABASE_URL: 'https://cxqulxxpaorglpwowaoq.supabase.co' });
  assert.equal(check(data, 'staging_is_separate'), 'BLOCKED');
});

test('server credentials in the public namespace block release without printing values', () => {
  const sentinel = 'synthetic-secret-must-not-appear';
  const { data, output } = inspect({ EXPO_PUBLIC_RAZORPAY_KEY_SECRET: sentinel });
  assert.equal(check(data, 'no_public_server_secrets'), 'BLOCKED');
  assert.ok(!output.includes(sentinel));
});

test('schema configuration does not grant production approval or claim remote signing verification', () => {
  const { data } = inspect({ DESII_DEPLOYMENT_ENV: 'production',
    EXPO_PUBLIC_SUPABASE_URL: 'https://cxqulxxpaorglpwowaoq.supabase.co',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic',
    EXPO_PUBLIC_DESII_BACKEND: 'supabase', EXPO_PUBLIC_DESII_SHOP_ID: 'desi-bites-cafe',
    EXPO_PUBLIC_SUPABASE_AUTH_SCHEMA_READY: '1' });
  assert.equal(check(data, 'supabase_project'), 'PASS');
  assert.equal(data.ready, false);
  assert.equal(check(data, 'supabase_release_selector'), 'PASS');
  assert.equal(check(data, 'supabase_auth_schema_ready'), 'PASS');
  assert.equal(check(data, 'supabase_auth_bridge'), 'PASS');
  assert.equal(check(data, 'release_gate'), 'BLOCKED');
  assert.equal(check(data, 'eas_project_linked'), 'BLOCKED');
  assert.equal(check(data, 'android_production_profile'), 'PASS');
  assert.equal(check(data, 'android_release_signing'), 'BLOCKED');
});

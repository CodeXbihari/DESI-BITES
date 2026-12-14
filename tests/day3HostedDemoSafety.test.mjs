import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const hostedDemo = readFileSync('scripts/verify-staging-demo.mjs', 'utf8');

test('hosted demo verification stays staging-scoped and leaves the separate shop read-only', () => {
  assert.match(hostedDemo, /requireDemoTarget\(env\.EXPO_PUBLIC_DESII_ENVIRONMENT,env\.EXPO_PUBLIC_SUPABASE_URL,'1'\)/);
  assert.match(hostedDemo, /const address_id='qa3-demo-api-address-'\+randomUUID\(\)/);
  assert.doesNotMatch(hostedDemo, /desii_edit_staff|\.from\(['"]shops['"]\)\.(?:insert|update|delete)/);
  assert.match(hostedDemo, /--remote=cxqulxxpaorglpwowaoq/);
  assert.match(hostedDemo, /response\.status===401/);
  assert.doesNotMatch(hostedDemo, /--reveal|console\.log\([^\n]*(access_token|refresh_token|password)/i);
});

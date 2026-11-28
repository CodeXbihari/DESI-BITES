import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('MSG91 credentials and provider endpoint are absent from frontend auth code', async () => {
  const files = ['src/context/AuthContext.tsx', 'src/services/authService.ts', 'src/services/authService.web.ts', 'src/services/nativeCustomerCallable.ts'];
  for (const file of files) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /MSG91_AUTH_KEY|MSG91_OTP_TEMPLATE_ID|control\.msg91\.com|authkey\s*:/i);
  }
});

test('MSG91 backend authentication service contains no credential/OTP logging', async () => {
  const source = await readFile(new URL('../functions/src/msg91AuthService.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /console\.(log|info|warn|error)|logger\.(log|info|warn|error)/);
});

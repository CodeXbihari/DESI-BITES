import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('identity migration requires a verified Supabase email subject and preserves app UID mappings', async () => {
  const paths = ['../supabase/staging/20261205000100_supabase_email_auth_identity.sql', '../supabase/operations/production_supabase_email_auth_identity.sql'];
  for (const path of paths) {
    const sql = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.match(sql, /email_confirmed_at is not null/);
    assert.match(sql, /auth_identity_map/);
    assert.match(sql, /source text not null check \(source in \('new_customer','operator_verified'\)\)/);
    assert.match(sql, /desii_provision_identity/);
    assert.match(sql, /firebase_phone_accounts/);
    assert.match(sql, /phoneNumber',account_phone/);
    assert.doesNotMatch(sql, /auth\.jwt\(\)->>'iss'.*firebase/i);
  }
});

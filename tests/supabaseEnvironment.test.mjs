import test from 'node:test';
import assert from 'node:assert/strict';
import { requireSupabaseEnvironment, STAGING_SUPABASE_URL, PRODUCTION_SUPABASE_URL } from '../src/config/supabaseEnvironment.ts';
const key = 'sb_publishable_synthetic';
test('staging and production can select only their own exact project URLs', () => {
  assert.equal(requireSupabaseEnvironment('staging', STAGING_SUPABASE_URL, key).environment, 'staging');
  assert.equal(requireSupabaseEnvironment('production', PRODUCTION_SUPABASE_URL, key).environment, 'production');
  for (const [env,url] of [['staging',PRODUCTION_SUPABASE_URL],['production',STAGING_SUPABASE_URL],
    ['staging',STAGING_SUPABASE_URL+'/'],['staging','https://unknown.supabase.co']]) {
    assert.throws(() => requireSupabaseEnvironment(env,url,key), /does not match/);
  }
});
test('environment and public key must be explicit', () => {
  assert.throws(() => requireSupabaseEnvironment(undefined,STAGING_SUPABASE_URL,key), /explicit/);
  assert.throws(() => requireSupabaseEnvironment('staging',STAGING_SUPABASE_URL,'sb_secret_synthetic'), /publishable/);
  assert.throws(() => requireSupabaseEnvironment('staging',STAGING_SUPABASE_URL,''), /publishable/);
});
test('development is restricted to an explicit local loopback endpoint', () => {
  assert.equal(requireSupabaseEnvironment('development','http://127.0.0.1:54321',key).environment,'development');
  for(const url of [STAGING_SUPABASE_URL,PRODUCTION_SUPABASE_URL,'http://192.168.1.1:54321',
    'http://localhost:54321/path','http://user:password@localhost:54321','http://localhost:54321?key=x']) {
    assert.throws(() => requireSupabaseEnvironment('development',url,key), /loopback/);
  }
});

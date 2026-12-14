import test from 'node:test';
import assert from 'node:assert/strict';
import { isSupabasePreviewEnabled } from '../src/config/supabasePreview.ts';

test('standalone Supabase preview is enabled only for staging demo builds', () => {
  const env = process.env;
  const original = {
    backend: env.EXPO_PUBLIC_DESII_BACKEND,
    environment: env.EXPO_PUBLIC_DESII_ENVIRONMENT,
    demo: env.EXPO_PUBLIC_STAGING_DEMO_AUTH,
    dev: globalThis.__DEV__,
  };
  try {
    globalThis.__DEV__ = false;
    env.EXPO_PUBLIC_DESII_BACKEND = 'supabase';
    env.EXPO_PUBLIC_DESII_ENVIRONMENT = 'staging';
    env.EXPO_PUBLIC_STAGING_DEMO_AUTH = '1';
    assert.equal(isSupabasePreviewEnabled(), true);

    env.EXPO_PUBLIC_STAGING_DEMO_AUTH = '0';
    assert.equal(isSupabasePreviewEnabled(), false);

    env.EXPO_PUBLIC_DESII_ENVIRONMENT = 'production';
    env.EXPO_PUBLIC_STAGING_DEMO_AUTH = '1';
    assert.equal(isSupabasePreviewEnabled(), false);

    env.EXPO_PUBLIC_DESII_BACKEND = 'firebase';
    env.EXPO_PUBLIC_DESII_ENVIRONMENT = 'staging';
    assert.equal(isSupabasePreviewEnabled(), false);
  } finally {
    for (const [key, value] of Object.entries({
      EXPO_PUBLIC_DESII_BACKEND: original.backend,
      EXPO_PUBLIC_DESII_ENVIRONMENT: original.environment,
      EXPO_PUBLIC_STAGING_DEMO_AUTH: original.demo,
    })) {
      if (value === undefined) delete env[key]; else env[key] = value;
    }
    if (original.dev === undefined) delete globalThis.__DEV__; else globalThis.__DEV__ = original.dev;
  }
});

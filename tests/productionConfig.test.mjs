import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const configure = require('../app.config.js');
const keys = ['DESII_BUILD_TARGET', 'EXPO_PUBLIC_DESII_SHOP_ID', 'EXPO_PUBLIC_FIREBASE_API_KEY',
  'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN', 'EXPO_PUBLIC_FIREBASE_APP_ID', 'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  'EXPO_PUBLIC_FIREBASE_APPCHECK_SITE_KEY', 'EXPO_PUBLIC_FIREBASE_VAPID_KEY', 'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  'EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY', 'EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY', 'GOOGLE_SERVICES_JSON', 'GOOGLE_SERVICE_INFO_PLIST', 'EAS_BUILD_PLATFORM',
  'EXPO_PUBLIC_DESII_ENVIRONMENT', 'EXPO_PUBLIC_DESII_BACKEND', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'EXPO_PUBLIC_SUPABASE_AUTH_SCHEMA_READY', 'EXPO_PUBLIC_AUTH_MODE', 'EXPO_PUBLIC_ADMIN_PREVIEW', 'EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED'];

async function withEnv(values, run) {
  values = { EXPO_PUBLIC_DESII_ENVIRONMENT: 'production', EXPO_PUBLIC_AUTH_MODE: 'supabase', EXPO_PUBLIC_DESII_BACKEND: 'supabase', EXPO_PUBLIC_SUPABASE_URL: 'https://cxqulxxpaorglpwowaoq.supabase.co', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic', ...values };
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    Object.assign(process.env, values);
    return await run();
  } finally {
    for (const key of keys) previous[key] === undefined ? delete process.env[key] : process.env[key] = previous[key];
  }
}

test('production builds fail closed without owner shop identity and mandatory web Firebase/App Check/Maps config', async () => {
  await withEnv({ DESII_BUILD_TARGET: 'web-production' }, async () => {
    assert.throws(() => configure({ config: {} }), /EXPO_PUBLIC_DESII_SHOP_ID/);
    process.env.EXPO_PUBLIC_DESII_SHOP_ID = 'owner-shop';
    assert.throws(() => configure({ config: {} }), /EXPO_PUBLIC_FIREBASE_API_KEY/);
    Object.assign(process.env, {
      EXPO_PUBLIC_FIREBASE_API_KEY: 'test-public-api', EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'example.invalid',
      EXPO_PUBLIC_FIREBASE_APP_ID: 'test-app', EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: 'test-sender',
      EXPO_PUBLIC_FIREBASE_APPCHECK_SITE_KEY: 'test-recaptcha-site-key', EXPO_PUBLIC_FIREBASE_VAPID_KEY: 'test-public-vapid',
      EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'other-project', EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY: 'test-maps-key',
    });
    assert.throws(() => configure({ config: {} }), /PROJECT_ID=desi-bytes-dbc89/);
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID = 'desi-bytes-dbc89';
    delete process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY;
    assert.throws(() => configure({ config: {} }), /EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY/);
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY = 'test-maps-key';
    assert.throws(() => configure({ config: {} }), /identity migration and RLS acceptance checks pass/);
  });
});

test('production Android build requires matching registered Firebase file and restricted Maps key', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'desii-prod-config-'));
  const filename = path.join(dir, 'google-services.json');
  try {
    await withEnv({ DESII_BUILD_TARGET: 'production', EXPO_PUBLIC_DESII_SHOP_ID: 'owner-shop', GOOGLE_SERVICES_JSON: filename }, async () => {
      await writeFile(filename, JSON.stringify({ project_info: { project_id: 'other-project' } }));
      assert.throws(() => configure({ config: {} }), /must belong to the configured Desi Bytes production project/);
      await writeFile(filename, JSON.stringify({ project_info: { project_id: 'desi-bytes-dbc89' } }));
      assert.throws(() => configure({ config: {} }), /restricted Google Maps Android key/);
      process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY = 'test-restricted-maps-key';
      assert.throws(() => configure({ config: {} }), /identity migration and RLS acceptance checks pass/);
    });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('production iOS requires its registered Firebase app independently of Android', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'desii-ios-config-'));
  const filename = path.join(dir, 'GoogleService-Info.plist');
  const config = { ios: { bundleIdentifier: 'com.desi.app' } };
  const plist = require('@expo/plist').default;
  try {
    await withEnv({ DESII_BUILD_TARGET: 'production', EAS_BUILD_PLATFORM: 'ios',
      EXPO_PUBLIC_DESII_SHOP_ID: 'owner-shop', GOOGLE_SERVICE_INFO_PLIST: filename,
      GOOGLE_SERVICES_JSON: path.join(dir, 'missing-google-services.json') }, async () => {
      assert.throws(() => configure({ config }), /registered GoogleService-Info.plist/);
      const values = { PROJECT_ID: 'desi-bytes-dbc89', BUNDLE_ID: 'com.other.app', GOOGLE_APP_ID: 'test-app-id' };
      await writeFile(filename, plist.build(values));
      assert.throws(() => configure({ config }), /must match the production Firebase project and iOS bundle identifier/);
      await writeFile(filename, plist.build({ ...values, BUNDLE_ID: config.ios.bundleIdentifier }));
      assert.throws(() => configure({ config }), /identity migration and RLS acceptance checks pass/);
    });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

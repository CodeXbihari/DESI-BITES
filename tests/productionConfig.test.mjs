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
  'EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY', 'EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY', 'GOOGLE_SERVICES_JSON'];

async function withEnv(values, run) {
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
      const result = configure({ config: {} });
      assert.equal(result.android.config.googleMaps.apiKey, 'test-restricted-maps-key');
    });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

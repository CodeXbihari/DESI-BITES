import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

test('Google Maps uses a separate Android native key and leaves web key to browser config', () => {
  const appConfig = require('../app.config.js');
  const saved = { android: process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY, web: process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY };
  try {
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY = 'android-test-key';
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY = 'web-test-key';
    const config = appConfig({ config: { android: { package: 'com.desi.app', config: { googleMaps: { unrelated: true } } }, plugins: [] } });
    assert.equal(config.android.config.googleMaps.apiKey, 'android-test-key');
    assert.equal(config.android.config.googleMaps.unrelated, true);
    assert.equal(JSON.stringify(config).includes('web-test-key'), false);
    assert.equal(config.plugins.some(plugin => Array.isArray(plugin) && plugin[0] === 'expo-location' && plugin[1].isAndroidBackgroundLocationEnabled === false), true);
  } finally {
    if (saved.android === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY; else process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY = saved.android;
    if (saved.web === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY; else process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY = saved.web;
  }
});

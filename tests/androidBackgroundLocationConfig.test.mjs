import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const configure = require('../app.config.js');

test('Android background location permissions follow the explicit tracking build flag', () => {
  const previous = process.env.EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED;
  try {
    process.env.EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED = '1';
    const result = configure({ config: {} });
    const locationPlugin = result.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === 'expo-location');
    assert.equal(locationPlugin?.[1]?.isAndroidBackgroundLocationEnabled, true);
    assert.equal(locationPlugin?.[1]?.isAndroidForegroundServiceEnabled, true);
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED;
    else process.env.EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED = previous;
  }
});

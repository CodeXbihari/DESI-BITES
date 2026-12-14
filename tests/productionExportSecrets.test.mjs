import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const configure = require('../app.config.js');
const keys = ['NODE_ENV', 'DESII_BUILD_TARGET', 'EXPO_PUBLIC_AUTH_MODE', 'EXPO_PUBLIC_ADMIN_PREVIEW',
  'EXPO_PUBLIC_ADMIN_DEMO_ENABLED', 'EXPO_PUBLIC_ADMIN_DEMO_PHONE', 'EXPO_PUBLIC_ADMIN_DEMO_OTP'];

test('release Expo config strips the local mock Admin credential before bundling', () => {
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.NODE_ENV = 'production';
    process.env.EXPO_PUBLIC_AUTH_MODE = 'mock';
    process.env.EXPO_PUBLIC_ADMIN_PREVIEW = '0';
    process.env.EXPO_PUBLIC_ADMIN_DEMO_ENABLED = '1';
    process.env.EXPO_PUBLIC_ADMIN_DEMO_PHONE = '+919999999999';
    process.env.EXPO_PUBLIC_ADMIN_DEMO_OTP = '649281';

    assert.throws(() => configure({ config: {} }), /local state instead of a verified production backend/);

    assert.equal(process.env.EXPO_PUBLIC_AUTH_MODE, 'mock'); // Rejection never switches the authentication provider.
    assert.equal(process.env.EXPO_PUBLIC_ADMIN_DEMO_ENABLED, '1'); // Fail closed; do not silently sanitize a preview into a release.
    assert.equal(process.env.EXPO_PUBLIC_ADMIN_DEMO_PHONE, undefined);
    assert.equal(process.env.EXPO_PUBLIC_ADMIN_DEMO_OTP, undefined);
  } finally {
    for (const key of keys) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  }
});

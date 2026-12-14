import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import packageJson from '../../package.json' with { type: 'json' };

const require = createRequire(import.meta.url);

test('Android stage entry selects the Supabase application without Firebase Auth bootstrap', async () => {
  const entry = await readFile(new URL('../../index.js', import.meta.url), 'utf8');
  const { transforms } = require('../../plugins/withStage1Android.cjs');
  const gradle = transforms.addGradle('');
  assert.match(entry, /registerComponent\('DesiiBitesStage1', \(\) => require\('\.\/App'\)\.default\)/);
  assert.doesNotMatch(gradle, /stage1Implementation .*firebase-(auth|firestore)/);
  assert.match(gradle, /Stage 1 runs the shared Supabase application; Firebase Auth\/Firestore are absent/);
  assert.equal(packageJson.dependencies['@react-native-firebase/auth'], undefined);
  assert.equal(packageJson.dependencies['@react-native-firebase/firestore'], undefined);
  assert.equal(packageJson.dependencies['@react-native-firebase/app-check'], undefined);
  assert.ok(packageJson.dependencies['@react-native-firebase/messaging']);
});

test('production build requires explicit Supabase environment and verified schema gate', async () => {
  const source = await readFile(new URL('../../app.config.js', import.meta.url), 'utf8');
  assert.match(source, /EXPO_PUBLIC_AUTH_MODE !== 'supabase'/);
  assert.match(source, /EXPO_PUBLIC_DESII_BACKEND !== 'supabase'/);
  assert.match(source, /EXPO_PUBLIC_SUPABASE_AUTH_SCHEMA_READY !== '1'/);
});

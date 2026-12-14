import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import packageJson from '../../package.json' with { type: 'json' };

test('Android stage entry selects the Supabase application without Firebase Auth bootstrap', async () => {
  const entry = await readFile(new URL('../../index.js', import.meta.url), 'utf8');
  const application = await readFile(new URL('../../android/app/src/main/java/com/desi/app/MainApplication.kt', import.meta.url), 'utf8');
  const gradle = await readFile(new URL('../../android/app/build.gradle', import.meta.url), 'utf8');
  assert.match(entry, /registerComponent\('DesiiBitesStage1', \(\) => require\('\.\/App'\)\.default\)/);
  assert.doesNotMatch(application, /Stage1FirebaseBootstrap|Stage1RuntimePackage/);
  assert.doesNotMatch(gradle, /stage1Implementation .*firebase-(auth|firestore)/);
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

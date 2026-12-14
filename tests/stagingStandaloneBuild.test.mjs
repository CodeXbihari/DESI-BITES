import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { transforms } = require('../plugins/withStage1Android.cjs');
const gradle = transforms.addGradle('');
const activity = transforms.addActivity('override fun getMainComponentName(): String = "main"');
const plugin = readFileSync('plugins/withStage1Android.cjs', 'utf8');
const manifest = readFileSync('plugins/stage1/StandaloneAndroidManifest.xml', 'utf8');
const launcher = readFileSync('scripts/with-environment.mjs', 'utf8');
const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));

test('standalone Stage 1 is bundled, signed with the debug key and not Metro-debuggable', () => {
  assert.match(gradle, /stage1Standalone\s*\{[\s\S]*?applicationIdSuffix '\.stage1'[\s\S]*?debuggable false[\s\S]*?signingConfig signingConfigs\.debug/);
  assert.match(gradle, /react \{ debuggableVariants\.add\('stage1'\) \}/);
  assert.doesNotMatch(gradle, /debuggableVariants\.add\('stage1Standalone'\)/);
  assert.match(gradle, /stage1StandaloneConfig = file\('src\/stage1Standalone\/google-services\.json'\)/);
  assert.match(plugin, /processStage1StandaloneGoogleServices/);
  assert.match(activity, /BuildConfig\.BUILD_TYPE == "stage1Standalone"/);
});

test('standalone Stage 1 disables cleartext and does not change debug or production manifests', () => {
  assert.match(manifest, /usesCleartextTraffic="false"/);
  assert.match(manifest, /allowBackup="false"/);
  assert.doesNotMatch(manifest, /usesCleartextTraffic="true"/);
  assert.match(plugin, /stage1\/StandaloneAndroidManifest\.xml/);
  assert.match(manifest, /android\.permission\.ACCESS_BACKGROUND_LOCATION/);
  assert.match(manifest, /android\.permission\.FOREGROUND_SERVICE_LOCATION/);
  assert.match(plugin, /app\/src\/stage1Standalone/);
  assert.doesNotMatch(plugin, /app\/src\/main\/AndroidManifest\.xml/);
});

test('staging standalone launcher pins staging demo auth and calls only the standalone Gradle task', () => {
  assert.match(packageJson.scripts['android:stage1:standalone'], /staging --demo-auth --android-standalone-build/);
  assert.match(launcher, /environment !== 'staging'/);
  assert.match(launcher, /:app:assembleStage1Standalone/);
  assert.doesNotMatch(launcher, /newArchEnabled=false/);
  assert.match(launcher, /DESII_BUILD_TARGET: 'stage1'/);
  assert.doesNotMatch(packageJson.scripts['android:stage1:standalone'], /production/);
});

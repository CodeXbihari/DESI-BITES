import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const config = JSON.parse(readFileSync(new URL('../firebase.stage5.emulators.json', import.meta.url), 'utf8'));
const projectId = 'demo-desi-bites-stage5-test';

test('Stage5 emulator has a synthetic project and ports distinct from the existing Stage1 suite', () => {
  assert.match(projectId, /^demo-/);
  assert.deepEqual(Object.fromEntries(['functions', 'auth', 'firestore', 'pubsub'].map(name => [name, config.emulators[name].port])), { functions: 5101, auth: 9199, firestore: 8180, pubsub: 8185 });
  assert.ok(config.emulators.ui.enabled === false);
  assert.notDeepEqual([5101, 9199, 8180, 8185], [5001, 9099, 8080, 8085]);
});

test('the destructive seed helper accepts only the complete Stage5 loopback boundary', () => {
  const script = 'import("./tests/emulator/helpers.mjs").then(m => m.requireLocalEmulators())';
  const exact = { ...process.env, DESII_STAGE5_ISOLATED_TEST: '1', FUNCTIONS_EMULATOR: 'true', GCLOUD_PROJECT: projectId,
    FIREBASE_CONFIG: JSON.stringify({ projectId }), FUNCTIONS_EMULATOR_HOST: '127.0.0.1:5101',
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9199' };
  const allowed = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script], { encoding: 'utf8', env: exact });
  assert.equal(allowed.status, 0, allowed.stderr);
  const wrong = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script], { encoding: 'utf8', env: { ...exact, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' } });
  assert.notEqual(wrong.status, 0);
  assert.match(wrong.stderr, /synthetic project/);
});

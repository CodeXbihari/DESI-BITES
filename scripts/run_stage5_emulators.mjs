import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectId = 'demo-desi-bites-stage5-test';
const configPath = path.join(root, 'firebase.stage5.emulators.json');
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const expected = { functions: 5101, auth: 9199, firestore: 8180, pubsub: 8185 };

if (config.emulators.singleProjectMode !== true || config.emulators.ui?.enabled !== false
  || Object.entries(expected).some(([name, port]) => config.emulators[name]?.host !== '127.0.0.1' || config.emulators[name]?.port !== port)
  || config.functions?.[0]?.source !== 'functions') {
  console.error('BLOCKED: Stage5 emulator configuration does not match the approved isolated loopback boundary.'); process.exit(1);
}
if ((process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== projectId)
  || (process.env.FIRESTORE_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST !== `127.0.0.1:${expected.firestore}`)
  || (process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST !== `127.0.0.1:${expected.auth}`)
  || (process.env.FUNCTIONS_EMULATOR_HOST && process.env.FUNCTIONS_EMULATOR_HOST !== `127.0.0.1:${expected.functions}`)) {
  console.error('BLOCKED: Existing Firebase environment points to another project or emulator. Nothing started.'); process.exit(1);
}
for (const port of Object.values(expected)) {
  const result = await new Promise(resolve => {
    const server = createServer();
    server.once('error', error => resolve({ free: false, code: error.code ?? 'UNKNOWN' }));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve({ free: true, code: null })));
  });
  if (!result.free) {
    const reason = result.code === 'EADDRINUSE' ? 'is already in use' : `cannot be checked from this process (${result.code})`;
    console.error(`BLOCKED: Stage5 loopback port ${port} ${reason}. Nothing started.`); process.exit(1);
  }
}

const javaHome = process.env.JAVA_HOME;
const javaCommand = javaHome ? path.join(javaHome, 'bin', 'java') : 'java';
const java = spawnSync(javaCommand, ['-version'], { encoding: 'utf8' });
const major = Number((java.stderr + java.stdout).match(/version "(\d+)/)?.[1]);
if (java.status !== 0 || !Number.isFinite(major) || major < 21) {
  console.error('BLOCKED: isolated Stage5 Firestore integration requires Java >=21. No emulator started and no data was cleared.'); process.exit(1);
}

const build = spawnSync('npm', ['--prefix', 'functions', 'run', 'build'], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const tests = [
  'tests/emulator/firestoreRules.test.mjs',
  'tests/emulator/repositories.test.mjs',
  'functions/tests/emulator/customerJourney.test.mjs',
  'functions/tests/emulator/quote.test.mjs',
  'functions/tests/emulator/order.test.mjs',
  'functions/tests/emulator/admin.test.mjs',
  'functions/tests/emulator/staff.test.mjs',
  'functions/tests/emulator/location.test.mjs',
  'functions/tests/emulator/notification.test.mjs',
  // Run production-rules checks last because the emulator loads rules per test environment.
  'tests/emulator/productionRules.test.mjs',
];
const testCommand = [process.execPath, '--experimental-strip-types', '--test', '--test-concurrency=1', ...tests].join(' ');
const isolatedEnv = { ...process.env, CI: 'true', FIREBASE_CLI_DISABLE_TELEMETRY: '1', DESII_STAGE5_ISOLATED_TEST: '1',
  GCLOUD_PROJECT: projectId, FIREBASE_CONFIG: JSON.stringify({ projectId }), FUNCTIONS_EMULATOR: 'true',
  FUNCTIONS_EMULATOR_HOST: `127.0.0.1:${expected.functions}`, FIRESTORE_EMULATOR_HOST: `127.0.0.1:${expected.firestore}`,
  FIREBASE_AUTH_EMULATOR_HOST: `127.0.0.1:${expected.auth}` };
for (const name of ['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_TOKEN', 'MSG91_AUTH_KEY', 'MSG91_OTP_TEMPLATE_ID',
  'EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY', 'EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY', 'GOOGLE_MAPS_API_KEY', 'DEBUG']) delete isolatedEnv[name];
if (javaHome) isolatedEnv.PATH = `${path.join(javaHome, 'bin')}${path.delimiter}${isolatedEnv.PATH ?? ''}`;
const result = spawnSync(process.execPath, [
  'node_modules/firebase-tools/lib/bin/firebase.js', 'emulators:exec',
  '--config', 'firebase.stage5.emulators.json', '--project', projectId, '--only', 'auth,firestore,functions', testCommand,
], { cwd: root, stdio: 'inherit', env: isolatedEnv });
process.exit(result.status ?? 1);

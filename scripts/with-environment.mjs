import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { requireSupabaseEnvironment } from '../src/config/supabaseEnvironment.ts';
const root = new URL('../', import.meta.url);
const [environment, ...args] = process.argv.slice(2);
if (!['development', 'staging', 'production'].includes(environment)) throw new Error('Choose development, staging or production.');
const selected = parseEnv(readFileSync(new URL(`.env.${environment}`, root), 'utf8'));
for (const name of Object.keys(selected)) {
  if (!name.startsWith('EXPO_PUBLIC_') && !['DESII_DEPLOYMENT_ENV', 'DESII_STAGING_PROJECT_REF'].includes(name)) {
    throw new Error('Frontend environment file contains a non-public configuration variable.');
  }
  if (/(SERVICE_ROLE|PRIVATE_KEY|KEY_SECRET|AUTH_KEY|TOKEN_AUTH|DISPATCH_KEY|DIGEST_KEY|SERVICE_ACCOUNT|DB_URL)/.test(name)) {
    throw new Error('Frontend environment file contains a server credential variable.');
  }
}
if (selected.EXPO_PUBLIC_DESII_ENVIRONMENT !== environment) throw new Error('Environment file selection differs from launcher selection.');
const target = requireSupabaseEnvironment(environment, selected.EXPO_PUBLIC_SUPABASE_URL, selected.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
if (environment !== 'development' && [selected.EXPO_PUBLIC_CUSTOMER_EMULATOR,
  selected.EXPO_PUBLIC_ADMIN_PREVIEW, selected.EXPO_PUBLIC_ADMIN_DEMO_ENABLED].includes('1')) {
  throw new Error('Hosted environments cannot use emulator or demo preview flags.');
}
if (selected.EXPO_PUBLIC_AUTH_MODE !== 'supabase' || selected.EXPO_PUBLIC_DESII_BACKEND !== 'supabase') {
  throw new Error('The isolated environment requires the Supabase backend and real authentication.');
}
if (!selected.EXPO_PUBLIC_DESII_SHOP_ID || selected.EXPO_PUBLIC_DESII_SHOP_ID === 'demo-desi-bites') throw new Error('Select the provisioned shop for this environment.');
const demoIndex = args.indexOf('--demo-auth');
if (demoIndex >= 0) {
  if (environment !== 'staging') throw new Error('Demo authentication cannot run against production or development.');
  selected.EXPO_PUBLIC_STAGING_DEMO_AUTH = '1';
  selected.EXPO_PUBLIC_DESII_SHOP_ID = 'qa3-restaurant';
  args.splice(demoIndex, 1);
}
if (args.length === 1 && args[0] === '--check') {
  console.log(JSON.stringify({ environment, endpoint: target.endpoint, configurationValid: true,
    authenticationVerified: false, productionReleaseApproved: false }));
} else {
  if (environment === 'production') throw new Error('Production execution requires separate release approval.');
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(PATH|HOME|USER|SHELL|TMPDIR|JAVA_HOME|ANDROID_HOME|ANDROID_SDK_ROOT|LANG|LC_.*|TERM)$/.test(name)));
  const stage1Target = args[0] === '--android-build' || args[0] === '--android-standalone-build' || demoIndex >= 0;
  const childEnv = { ...inherited, ...selected, ...(stage1Target ? { DESII_BUILD_TARGET: 'stage1' } : {}),
    EXPO_NO_DOTENV: '1', NODE_ENV: 'development' };
  const result = args[0] === '--android-standalone-build'
    ? spawnSync(fileURLToPath(new URL('../android/gradlew', import.meta.url)), [':app:assembleStage1Standalone'], {
      cwd: fileURLToPath(new URL('../android/', import.meta.url)), stdio: 'inherit', env: childEnv,
    })
    : spawnSync(process.execPath, [fileURLToPath(new URL('node_modules/expo/bin/cli', root)),
      ...(args[0] === '--android-build' ? ['run:android', '--variant', 'stage1', ...args.slice(1)] : ['start', '--clear', ...args])], {
      cwd: root, stdio: 'inherit', env: childEnv,
    });
  process.exitCode = result.status ?? 1;
}

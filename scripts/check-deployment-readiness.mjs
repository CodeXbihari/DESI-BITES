// Local inspection only. Does not contact providers, build, deploy or write files.
import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const readOptional = file => existsSync(new URL(file, root)) ? read(file) : null;
const results = [];
function check(name, passed, remediation) {
  results.push({ check: name, status: passed ? 'PASS' : 'BLOCKED', ...(passed ? {} : { remediation }) });
}
const env = process.env;
const target = env.DESII_DEPLOYMENT_ENV;
const expectedProject = target === 'production'
  ? 'cxqulxxpaorglpwowaoq' : env.DESII_STAGING_PROJECT_REF;
check('explicit_environment', ['staging', 'production'].includes(target),
  'Set DESII_DEPLOYMENT_ENV to staging or production.');
check('staging_is_separate', target !== 'staging' || Boolean(expectedProject
  && /^[a-z0-9]{20}$/.test(expectedProject) && expectedProject !== 'cxqulxxpaorglpwowaoq'),
  'Configure a separate staging project reference.');
check('supabase_project', Boolean(expectedProject && env.EXPO_PUBLIC_SUPABASE_URL
  === `https://${expectedProject}.supabase.co`), 'Configure the exact approved environment project URL.');
check('publishable_key_present', Boolean(env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')),
  'Configure a publishable key for the same project; ownership requires a hosted check.');
check('supabase_selected', env.EXPO_PUBLIC_DESII_BACKEND === 'supabase', 'Select the Supabase data backend.');
check('mock_auth_disabled', env.EXPO_PUBLIC_AUTH_MODE === 'supabase', 'Disable mock authentication.');
check('emulators_disabled', env.EXPO_PUBLIC_CUSTOMER_EMULATOR !== '1', 'Disable local emulator routing.');
check('admin_preview_disabled', env.EXPO_PUBLIC_ADMIN_PREVIEW !== '1'
  && env.EXPO_PUBLIC_ADMIN_DEMO_ENABLED !== '1', 'Disable demo/admin preview flags.');
check('shop_configured', Boolean(env.EXPO_PUBLIC_DESII_SHOP_ID
  && env.EXPO_PUBLIC_DESII_SHOP_ID !== 'demo-desi-bites'), 'Configure the approved environment shop.');
const privatePublicNames = Object.keys(env).filter(name => name.startsWith('EXPO_PUBLIC_')
  && /(?:SERVICE_ROLE|PRIVATE_KEY|KEY_SECRET|AUTH_KEY|TOKEN_AUTH|DISPATCH_KEY|DIGEST_KEY|SERVICE_ACCOUNT|DB_URL)/.test(name));
check('no_public_server_secrets', privatePublicNames.length === 0,
  'Remove server credential variables from the public namespace. Values are never printed.');
const previewSelector = read('src/config/supabasePreview.ts');
check('supabase_release_selector', previewSelector.includes("EXPO_PUBLIC_DESII_ENVIRONMENT === 'staging'")
  && previewSelector.includes("EXPO_PUBLIC_STAGING_DEMO_AUTH === '1'")
  && previewSelector.includes("EXPO_PUBLIC_DESII_BACKEND !== 'supabase'"),
  'Allow Supabase preview only for development or explicitly isolated staging demo builds.');
const appConfig = JSON.parse(read('app.json')).expo;
const productionBuild = JSON.parse(read('eas.json')).build?.production;
check('supabase_auth_schema_ready', env.EXPO_PUBLIC_SUPABASE_AUTH_SCHEMA_READY === '1'
  && /EXPO_PUBLIC_SUPABASE_AUTH_SCHEMA_READY !== '1'/.test(read('app.config.js')),
  'Apply and verify the production email identity schema/RLS acceptance before setting the production build flag.');
check('release_gate', false,
  'This read-only checker never grants production approval; approve only the reviewed immutable manifest and listed operations.');
check('supabase_auth_bridge', !read('src/backend/supabase/client.ts').includes('createFirebaseAccessToken'),
  'Replace the Firebase identity bridge with Supabase Auth and verified identity mapping.');
const androidGradle = readOptional('android/app/build.gradle');
check('android_native_project_present', Boolean(androidGradle),
  'Generate the Android native project from the Expo config.');
check('eas_project_linked', typeof appConfig.extra?.eas?.projectId === 'string'
  && /^[0-9a-f-]{36}$/i.test(appConfig.extra.eas.projectId),
  'Link the existing Expo project and record its project ID in app.json.');
check('android_production_profile', productionBuild?.channel === 'production'
  && productionBuild?.distribution === 'store' && productionBuild?.android?.buildType === 'app-bundle',
  'Configure the Android production profile for the production channel and store App Bundle.');
check('android_release_signing', env.DESII_EAS_ANDROID_SIGNING_VERIFIED === '1',
  'After linking EAS, inspect the production Android keystore with eas credentials and record verification for this read-only check.');
console.log(JSON.stringify({ repository: fileURLToPath(root), environment: target ?? 'unset',
  ready: results.every(result => result.status === 'PASS'), checks: results,
  limitations: ['Static checks only; no provider, RLS, device or payment execution is claimed.',
    'EAS cloud signing credentials require separate verification.',
    'The intentionally excluded migration is neither inspected nor applied.'] }, null, 2));
if (results.some(result => result.status !== 'PASS')) process.exitCode = 1;

export const EMULATOR_PROJECT = 'demo-desiibites-stage1';
export const STAGE5_EMULATOR_PROJECT = 'demo-desi-bites-stage5-test';
export const QUOTES_COLLECTION = 'customerQuotes';

export function emulatorProject(env: NodeJS.ProcessEnv = process.env): string {
  return env.DESII_STAGE5_ISOLATED_TEST === '1' ? STAGE5_EMULATOR_PROJECT : EMULATOR_PROJECT;
}

// Called on every invocation before creating/using any Admin client. Exact hosts
// deliberately match firebase.emulators.json; no production endpoint fallback.
export function requireQuoteEmulators(env: NodeJS.ProcessEnv = process.env): void {
  let project: unknown;
  try { project = JSON.parse(env.FIREBASE_CONFIG ?? '{}').projectId; }
  catch { throw new Error('Invalid local Firebase configuration.'); }
  const stage5 = env.DESII_STAGE5_ISOLATED_TEST === '1';
  const expectedProject = stage5 ? STAGE5_EMULATOR_PROJECT : EMULATOR_PROJECT;
  const firestoreHost = stage5 ? '127.0.0.1:8180' : '127.0.0.1:8080';
  const authHost = stage5 ? '127.0.0.1:9199' : '127.0.0.1:9099';
  if (env.FUNCTIONS_EMULATOR !== 'true' || env.GCLOUD_PROJECT !== expectedProject
    || project !== expectedProject
    || env.FIRESTORE_EMULATOR_HOST !== firestoreHost
    || env.FIREBASE_AUTH_EMULATOR_HOST !== authHost
    || (stage5 && env.FUNCTIONS_EMULATOR_HOST !== '127.0.0.1:5101')) {
    throw new Error('Quote callable requires the isolated local emulator suite.');
  }
}

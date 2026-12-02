import { HttpsError } from 'firebase-functions/v2/https';

type CallableRequestLike = { app?: { appId?: unknown } | null };
type Environment = Record<string, string | undefined>;

function isExactLocalEmulator(env: Environment): boolean {
  let configuredProject: unknown;
  try { configuredProject = JSON.parse(env.FIREBASE_CONFIG ?? '{}').projectId; }
  catch { return false; }
  if (env.FUNCTIONS_EMULATOR !== 'true' || configuredProject !== env.GCLOUD_PROJECT) return false;
  if (env.DESII_STAGE5_ISOLATED_TEST === '1') {
    return env.GCLOUD_PROJECT === 'demo-desi-bites-stage5-test'
      && env.FUNCTIONS_EMULATOR_HOST === '127.0.0.1:5101'
      && env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8180'
      && env.FIREBASE_AUTH_EMULATOR_HOST === '127.0.0.1:9199';
  }
  return env.GCLOUD_PROJECT === 'demo-desiibites-stage1'
    && env.FUNCTIONS_EMULATOR_HOST === '127.0.0.1:5001'
    && env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080'
    && env.FIREBASE_AUTH_EMULATOR_HOST === '127.0.0.1:9099';
}

/** Turn off the callable framework's pre-handler check only for exact local demo emulators. */
export function shouldEnforceCallableAppCheck(env: Environment = process.env): boolean {
  return !isExactLocalEmulator(env);
}

/** `request.app` is populated by the callable runtime only after token verification. */
export function hasVerifiedAppCheck(app: CallableRequestLike['app']): boolean {
  return !!app && typeof app.appId === 'string' && app.appId.trim().length > 0;
}

/**
 * Defense in depth for handler/unit invocation. Deployed onCall functions also
 * set enforceAppCheck:true, which rejects missing and invalid tokens before
 * entering the handler. Only exact local demo emulator boundaries are exempt.
 */
export function requireCallableAppCheck(request: CallableRequestLike, env: Environment = process.env): void {
  if (!shouldEnforceCallableAppCheck(env)) return;
  if (!hasVerifiedAppCheck(request.app)) throw new HttpsError('unauthenticated', 'App verification is required. Update and reopen the app.');
}

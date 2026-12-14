export const PRODUCTION_FIREBASE_PROJECT_ID = 'desi-bytes-dbc89';
export const STAGING_SUPABASE_PROJECT_REF = 'wfjsjsmbesykvvbcsqft';
export const PRODUCTION_SUPABASE_PROJECT_REF = 'cxqulxxpaorglpwowaoq';

export type NotificationRuntime = {
  environment: 'staging' | 'production';
  firebaseProjectId: string;
  allowedRecipientUids: ReadonlySet<string>;
  allowedDeviceTokenHashes: ReadonlySet<string>;
};

type RuntimeInput = {
  environment?: string;
  supabaseUrl?: string;
  firebaseProjectId?: string;
  firebaseServiceAccountProjectId?: string;
  allowedRecipientUids?: string;
  allowedDeviceTokenHashes?: string;
};

function list(value: string | undefined, pattern: RegExp): Set<string> {
  if (!value) return new Set();
  const entries = value.split(',').map(item => item.trim()).filter(Boolean);
  if (entries.length > 100 || entries.some(item => !pattern.test(item))) {
    throw new Error('Notification allowlist configuration is invalid.');
  }
  return new Set(entries);
}

export function resolveNotificationRuntime(input: RuntimeInput): NotificationRuntime {
  if (input.environment !== 'staging' && input.environment !== 'production') {
    throw new Error('Notification environment is not configured.');
  }
  const environment = input.environment;
  let url: URL;
  try { url = new URL(input.supabaseUrl ?? ''); }
  catch { throw new Error('Notification database target is invalid.'); }
  const ref = environment === 'staging' ? STAGING_SUPABASE_PROJECT_REF : PRODUCTION_SUPABASE_PROJECT_REF;
  if (url.protocol !== 'https:' || url.hostname !== `${ref}.supabase.co`) {
    throw new Error('Notification database environment mismatch.');
  }
  const firebaseProjectId = input.firebaseProjectId?.trim() ?? '';
  if (!/^[a-z][a-z0-9-]{4,62}$/.test(firebaseProjectId)
    || firebaseProjectId !== input.firebaseServiceAccountProjectId) {
    throw new Error('Notification Firebase project configuration mismatch.');
  }

  const allowedRecipientUids = list(input.allowedRecipientUids, /^[A-Za-z0-9:_-]{1,128}$/);
  const allowedDeviceTokenHashes = list(input.allowedDeviceTokenHashes, /^[a-f0-9]{64}$/);
  if (environment === 'staging') {
    if (firebaseProjectId === PRODUCTION_FIREBASE_PROJECT_ID) {
      throw new Error('Staging notifications cannot use the production Firebase project.');
    }
    if (allowedRecipientUids.size === 0 || allowedDeviceTokenHashes.size === 0) {
      throw new Error('Staging notification allowlists are required.');
    }
  } else if (firebaseProjectId !== PRODUCTION_FIREBASE_PROJECT_ID) {
    throw new Error('Production Firebase project configuration mismatch.');
  }

  return { environment, firebaseProjectId, allowedRecipientUids, allowedDeviceTokenHashes };
}

export function notificationRecipientAllowed(
  runtime: NotificationRuntime,
  uid: string,
  tokenHash: string,
): boolean {
  if (runtime.environment === 'production') return true;
  return runtime.allowedRecipientUids.has(uid) && runtime.allowedDeviceTokenHashes.has(tokenHash);
}

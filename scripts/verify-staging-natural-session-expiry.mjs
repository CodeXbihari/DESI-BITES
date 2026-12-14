import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';

const env = parseEnv(readFileSync('.env.staging', 'utf8'));
const DEMO_PROJECT = 'wfjsjsmbesykvvbcsqft';
if (env.EXPO_PUBLIC_DESII_ENVIRONMENT !== 'staging'
  || env.EXPO_PUBLIC_SUPABASE_URL !== `https://${DEMO_PROJECT}.supabase.co`) {
  throw Error('Expiry verification is restricted to the approved staging project.');
}
const credentials = JSON.parse(readFileSync('.env.staging.demo-accounts.json', 'utf8'));
if (credentials.project !== DEMO_PROJECT) throw Error('Staging test credentials required.');
const account = credentials.accounts.find(value => value.id === 'customer1');
if (!account) throw Error('Staging customer test identity is missing.');
const client = createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const url = `${env.EXPO_PUBLIC_SUPABASE_URL}/rest/v1/customer_profiles?select=uid&uid=eq.${encodeURIComponent(account.uid)}`;
const headers = token => ({ apikey: env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}` });

const login = await client.auth.signInWithPassword({ email: account.email, password: account.password });
if (login.error || !login.data.session) throw Error('Staging customer session could not be established.');
const initial = login.data.session;
const expiresAt = initial.expires_at;
const jwtPayload = JSON.parse(Buffer.from(initial.access_token.split('.')[1], 'base64url').toString('utf8'));
const tokenExpiry = Number(jwtPayload.exp);
if (!expiresAt || expiresAt * 1000 <= Date.now() || !Number.isSafeInteger(tokenExpiry)
  || Math.abs(tokenExpiry - expiresAt) > 2) throw Error('Provider returned an invalid session expiry.');
const issuedAt = new Date().toISOString();
console.log(JSON.stringify({ phase: 'session-created', issuedAt,
  signedTokenExpiresAt: new Date(tokenExpiry * 1000).toISOString(),
  expiresInSeconds: Math.max(0, tokenExpiry - Math.floor(Date.now() / 1000)) }));
async function profileRead(token) {
  const response = await fetch(url, { headers: headers(token) });
  const rows = response.ok ? await response.json().catch(() => null) : null;
  return { status: response.status, visibleRows: Array.isArray(rows) ? rows.length : null,
    ownProfileVisible: Array.isArray(rows) && rows.some(row => row?.uid === account.uid) };
}
try {
  const valid = await profileRead(initial.access_token);
  if (valid.status !== 200 || valid.visibleRows !== 1 || !valid.ownProfileVisible) {
    throw Error('Fresh provider session could not read its mapped profile.');
  }
  // Let the real issued JWT expire according to its signed exp claim. No clock
  // override, token forgery, Auth configuration change or protected-data write.
  // Supabase advises allowing for tens of seconds of clock skew between
  // servers. Probe beyond that window so a small verifier skew is not
  // mistaken for continued authorization after expiry.
  const postExpiryClockSkewMarginMs = 120_000;
  const waitMs = Math.max(0, tokenExpiry * 1000 + postExpiryClockSkewMarginMs - Date.now());
  console.log(JSON.stringify({ phase: 'waiting-for-natural-expiry', postExpiryClockSkewMarginSeconds: postExpiryClockSkewMarginMs / 1000,
    waitSeconds: Math.ceil(waitMs / 1000) }));
  await pause(waitMs);
  const expired = await profileRead(initial.access_token);
  const expiredAuthUser = await client.auth.getUser(initial.access_token);
  const expiredAuthRejected = !!expiredAuthUser.error;
  const expiredDenied = expired.status === 401 || expired.status === 403
    || (expired.status === 200 && expired.visibleRows === 0);
  if (!expiredAuthRejected || !expiredDenied) {
    throw Error(`Expired access token rejection failed (Auth rejected: ${expiredAuthRejected}; profile HTTP ${expired.status}, visible rows ${expired.visibleRows}).`);
  }
  const refreshed = await client.auth.refreshSession();
  if (refreshed.error || !refreshed.data.session || refreshed.data.session.access_token === initial.access_token) {
    throw Error('Refresh token did not establish a new session after natural access-token expiry.');
  }
  const accepted = await profileRead(refreshed.data.session.access_token);
  if (accepted.status !== 200 || accepted.visibleRows !== 1 || !accepted.ownProfileVisible) {
    throw Error('Refreshed staging session could not read its mapped profile.');
  }
  console.log(JSON.stringify({ phase: 'complete', issuedAt, signedTokenExpiryObserved: tokenExpiry,
    signedTokenExpiresAt: new Date(tokenExpiry * 1000).toISOString(),
    expiredJwtHttpStatus: expired.status, expiredJwtVisibleRows: expired.visibleRows,
    expiredJwtDeniedByRlsOrAuth: expiredDenied, expiredJwtAuthEndpointRejected: expiredAuthRejected,
    refreshedSessionAccepted: true, productionTouched: false }));
} finally {
  await client.auth.signOut({ scope: 'local' });
}

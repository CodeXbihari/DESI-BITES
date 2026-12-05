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
if (!expiresAt || expiresAt * 1000 <= Date.now()) throw Error('Provider returned an invalid session expiry.');
console.log(JSON.stringify({ phase: 'session-created', expiresInSeconds: Math.max(0, expiresAt - Math.floor(Date.now() / 1000)) }));
try {
  const valid = await fetch(url, { headers: headers(initial.access_token) });
  if (!valid.ok) throw Error('Fresh provider session was rejected by staging PostgREST.');
  // Let the real issued JWT expire according to its signed exp claim. No clock
  // override, token forgery, Auth configuration change or protected-data write.
  const waitMs = Math.max(0, expiresAt * 1000 + 30000 - Date.now());
  console.log(JSON.stringify({ phase: 'waiting-for-natural-expiry', waitSeconds: Math.ceil(waitMs / 1000) }));
  await pause(waitMs);
  const expired = await fetch(url, { headers: headers(initial.access_token) });
  if (expired.status !== 401) throw Error(`Expired JWT returned HTTP ${expired.status}; expected 401.`);
  const refreshed = await client.auth.refreshSession();
  if (refreshed.error || !refreshed.data.session || refreshed.data.session.access_token === initial.access_token) {
    throw Error('Refresh token did not establish a new session after natural access-token expiry.');
  }
  const accepted = await fetch(url, { headers: headers(refreshed.data.session.access_token) });
  if (!accepted.ok) throw Error('Refreshed staging session was not accepted.');
  console.log(JSON.stringify({ phase: 'complete', expiredJwtHttpStatus: expired.status,
    refreshedSessionAccepted: accepted.ok, productionTouched: false }));
} finally {
  await client.auth.signOut({ scope: 'local' });
}

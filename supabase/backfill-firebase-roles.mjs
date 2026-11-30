import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { mergeSupabaseRole } from '../functions/src/auth/supabaseRole.ts';

const require = createRequire(import.meta.url);
const { getGlobalDefaultAccount } = require('firebase-tools/lib/auth');
const { requireAuth } = require('firebase-tools/lib/requireAuth');
const { Client } = require('firebase-tools/lib/apiv2');

const project = 'desi-bytes-dbc89';
const args = process.argv.slice(2);
const applying = args.length === 1 && args[0] === '--apply';
if (!(applying || args.length === 1 && args[0] === '--dry-run')) {
  throw new Error('Specify --dry-run or --apply.');
}
if (process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Remove Firebase emulator settings.');

const accountsPath = '/v1/projects/' + project + '/accounts';
const auth = new Client({ urlPrefix: 'https://identitytoolkit.googleapis.com' });
const claims = user => JSON.parse(user.customAttributes ?? '{}');

async function main() {
  await requireAuth({ ...getGlobalDefaultAccount(), project });
  const candidates = [];
  let pageToken;
  do {
    const { body } = await auth.get(accountsPath + ':batchGet', {
      queryParams: { maxResults: 1000, ...(pageToken ? { pageToken } : {}) },
    });
    candidates.push(...(body.users ?? []));
    pageToken = body.nextPageToken;
  } while (pageToken);
  const pending = candidates.filter(user => {
    const existing = claims(user);
    return !isDeepStrictEqual(mergeSupabaseRole(existing), existing);
  });
  if (!applying) {
    console.log(JSON.stringify({ accounts: candidates.length, pending: pending.length, written: 0 }));
    return;
  }
  async function lookup(localId) {
    const { body } = await auth.post(accountsPath + ':lookup', { localId: [localId] });
    const users = body.users ?? [];
    if (users.length !== 1 || users[0].localId !== localId) throw new Error('Account lookup did not return the intended identity.');
    return claims(users[0]);
  }
  let written = 0;
  for (const user of pending) {
    const current = await lookup(user.localId);
    const next = mergeSupabaseRole(current);
    if (isDeepStrictEqual(current, next)) continue;
    await auth.post(accountsPath + ':update', { localId: user.localId, customAttributes: JSON.stringify(next) });
    if (!isDeepStrictEqual(await lookup(user.localId), next)) throw new Error('Account claims differed on read-back.');
    written++;
  }
  let verified = 0;
  for (const user of candidates) {
    const actual = await lookup(user.localId);
    const unaffectedClaims = { ...actual };
    delete unaffectedClaims.role;
    const original = claims(user);
    delete original.role;
    if (actual.role !== 'authenticated' || !isDeepStrictEqual(original, unaffectedClaims)) {
      throw new Error('Role or preservation verification failed.');
    }
    verified++;
  }
  console.log(JSON.stringify({ accounts: candidates.length, written, verified }));
}
main().catch(error => {
  console.error(error.name === 'FirebaseError' ? 'Firebase rejected the claim request.' : error.message);
  process.exitCode = 1;
});

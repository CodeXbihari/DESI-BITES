import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';import {spawnSync} from 'node:child_process';
import {requireDemoTarget,DEMO_URL,demoAccounts} from '../src/staging/demoPolicy.ts';
const require=createRequire(import.meta.url);
const appSource=readFileSync('App.tsx','utf8');
test('demo policy accepts only explicit staging endpoint and opt-in',()=>{
 assert.doesNotThrow(()=>requireDemoTarget('staging',DEMO_URL,'1'));
 for(const input of [['production',DEMO_URL,'1'],['staging','https://cxqulxxpaorglpwowaoq.supabase.co','1'],['staging',DEMO_URL,undefined]])assert.throws(()=>requireDemoTarget(...input));
 assert.equal(demoAccounts.length,6);assert.equal(new Set(demoAccounts.map(a=>a.email)).size,6);
 assert.ok(demoAccounts.every(a=>!('password'in a)));
});
test('Metro excludes demo UI/account implementation unless exact staging is enabled',()=>{
 const old={...process.env};try{
  delete process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH;
  delete require.cache[require.resolve('../metro.config.js')];const config=require('../metro.config.js');
  const context={resolveRequest:()=>{throw Error('Unexpected delegation');}};
  assert.match(config.resolver.resolveRequest(context,'./src/staging/demoLoginEntry','android').filePath,/src\/screens\/LoginScreen.tsx$/);
  process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH='1';process.env.EXPO_PUBLIC_DESII_ENVIRONMENT='production';
  assert.throws(()=>config.resolver.resolveRequest(context,'./src/staging/demoLoginEntry','web'),/cannot target production/);
  process.env.EXPO_PUBLIC_DESII_ENVIRONMENT='staging';process.env.EXPO_PUBLIC_SUPABASE_URL=DEMO_URL;
  assert.match(config.resolver.resolveRequest(context,'./src/staging/demoLoginEntry','android').filePath,/src\/staging\/demoLoginEntry.tsx$/);
 }finally{for(const k of Object.keys(process.env))if(!(k in old))delete process.env[k];Object.assign(process.env,old);}
});
test('provisioning and staging launcher reject production before remote access',()=>{
 const run=(file,args)=>spawnSync(process.execPath,['--experimental-strip-types',file,...args],{encoding:'utf8'});
 const provision=run('scripts/provision-staging-demo.mjs',['cxqulxxpaorglpwowaoq','--apply-staging']);
 assert.notEqual(provision.status,0);assert.match(provision.stderr,/Production rejected/);
 const launcher=run('scripts/with-environment.mjs',['production','--demo-auth','--check']);assert.notEqual(launcher.status,0);
});
test('temporary SQL retains RLS, trusted map, issuer and allowlist expiry without frontend grants',()=>{
 const sql=readFileSync('supabase/staging/20261205000400_temporary_demo_auth.sql','utf8');
 assert.match(sql,/enable row level security/);assert.match(sql,/revoke all on desii_private.staging_demo_identities from public,anon,authenticated/);
 assert.match(sql,/d.expires_at>statement_timestamp\(\)/);assert.match(sql,/auth_identity_map/);assert.match(sql,/wfjsjsmbesykvvbcsqft.supabase.co/);
 assert.match(sql,/phone_confirmed_at is not null/);assert.doesNotMatch(sql,/disable row level security|grant.*staging_demo_identities/i);
});
test('staging tenant selection follows mapped identity and resets on logout',async()=>{
 const {applyStagingIdentity,stagingShopOverride}=await import('../src/staging/shopContext.ts');
 const old={...process.env};try{
  process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH='1';process.env.EXPO_PUBLIC_DESII_ENVIRONMENT='staging';process.env.EXPO_PUBLIC_SUPABASE_URL=DEMO_URL;
  applyStagingIdentity('qa3-owner-b');assert.equal(stagingShopOverride(),'desi-bites-staging');
  applyStagingIdentity('qa3-owner');assert.equal(stagingShopOverride(),'qa3-restaurant');
  applyStagingIdentity(null);assert.equal(stagingShopOverride(),null);
  process.env.EXPO_PUBLIC_DESII_ENVIRONMENT='production';assert.throws(()=>applyStagingIdentity('qa3-owner'));
 }finally{for(const k of Object.keys(process.env))if(!(k in old))delete process.env[k];Object.assign(process.env,old);}
});
test('Supabase owner enters protected workspace only after server membership verification in every hosted environment',()=>{
 const route=appSource.slice(appSource.indexOf('Supabase identities must resolve owner membership'));
 assert.match(route,/EXPO_PUBLIC_AUTH_MODE === 'supabase'/);
 assert.match(route,/EXPO_PUBLIC_DESII_BACKEND === 'supabase'/);
 assert.match(route,/!supabaseAuth \|\| !user \|\| isMockAuth/);
 assert.match(route,/createAdminApi\(user\.uid\)\.access\(\)/);
 assert.match(route,/access\.uid === user\.uid && access\.role === 'owner'/);
 assert.match(route,/const openAdmin = \(\) =>/);
 assert.match(route,/setOwnerRoleCheck\(\{ uid, status: 'pending' \}\)/);
 assert.match(route,/createAdminApi\(uid\)\.access\(\)/);
 assert.match(route,/onOpenAdmin=\{openAdmin\}/);
 assert.match(route,/Shop administration unavailable/);
 assert.match(route,/if \(route === 'owner' && adminUid && user\?\.uid === adminUid\)/);
 assert.match(route,/ownerPending = supabaseIdentity && \(!ownerCheckCurrent \|\| ownerRoleCheck\.status === 'pending'\)/);
 assert.match(route,/ownerVerified: supabaseIdentity \? ownerRoleCheck\?\.status === 'owner' : adminUid === user\?\.uid/);
 assert.match(route,/verificationFailed: !!user && \(\!\!staff\.error \|\| \(supabaseIdentity && ownerRoleCheck\?\.status === 'failed'\)\)/);
});
test('production owner email provisioning trusts only the verified exact email and persists shop membership',()=>{
 const sql=readFileSync('supabase/operations/production_allowlisted_owner_email.sql','utf8');
 assert.match(sql,/desii_private\.verified_supabase_subject\(\)/);
 assert.match(sql,/select lower\(u\.email\)/);
 assert.match(sql,/account_email = 'desiibites1@gmail\.com'/);
 assert.match(sql,/insert into public\.shop_members\(shop_id,uid,role,active,granted_by,granted_at,removed_at\)/);
 assert.match(sql,/values\('desi-bites-cafe',actor,'owner',true/);
 assert.match(sql,/revoke all on function public\.desii_provision_identity\(\) from public,anon,authenticated/);
 assert.match(sql,/grant execute on function public\.desii_provision_identity\(\) to authenticated/);
});

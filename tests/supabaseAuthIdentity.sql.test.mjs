// Local PostgreSQL execution only. Never contacts Supabase or sends an OTP.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const ids={customer:'11111111-1111-4111-8111-111111111111',owner:'22222222-2222-4222-8222-222222222222',
  rider:'33333333-3333-4333-8333-333333333333',other:'44444444-4444-4444-8444-444444444444'};
const issuer='https://wfjsjsmbesykvvbcsqft.supabase.co/auth/v1';
async function bootstrap(){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,phone text,phone_confirmed_at timestamptz,is_anonymous boolean default false,
 banned_until timestamptz,raw_user_meta_data jsonb default '{}');
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
 grant usage on schema auth to authenticated;create publication supabase_realtime;`);
 const manifest=JSON.parse(readFileSync(new URL('../config/supabase/staging-migrations.json',import.meta.url),'utf8'));
 for(const entry of manifest.migrations) await db.exec(readFileSync(new URL('../'+entry.file,import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../supabase/staging/20261204000100_supabase_auth_identity.sql',import.meta.url),'utf8'));
 for(const [index,id] of Object.values(ids).entries()) await db.query(
   "insert into auth.users(id,phone,phone_confirmed_at,raw_user_meta_data) values($1,$2,now(),'{\"role\":\"owner\"}')",[id,'91900000000'+index]);
 await db.exec(`insert into public.accounts(uid) values('legacy-owner'),('legacy-rider');
 insert into desii_private.auth_identity_map(auth_user_id,account_uid,source) values
 ('${ids.owner}','legacy-owner','operator_verified'),('${ids.rider}','legacy-rider','operator_verified');
 insert into public.shops(id,name,fulfillment_options) values('qa-auth','Fixture','{delivery}');
 insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at) values
 ('qa-auth','legacy-owner','owner',true,'operator',now()),('qa-auth','legacy-rider','delivery',true,'operator',now());`);
 return db;
}
async function as(db,who,action,overrides={}){
 await db.exec('begin;set local role authenticated;');
 await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({iss:issuer,aud:'authenticated',role:'authenticated',sub:ids[who],...overrides})]);
 try{return await action();}finally{await db.exec('rollback;');}
}
test('identity mapping, profile ownership and role isolation in local PostgreSQL',async t=>{
 const db=await bootstrap();t.after(()=>db.close());
 await t.test('confirmed user gets one stable application ID and no membership despite owner metadata',async()=>{
   await as(db,'customer',async()=>{
     const first=(await db.query('select public.desii_provision_identity() as identity')).rows[0].identity;
     const second=(await db.query('select public.desii_provision_identity() as identity')).rows[0].identity;
     assert.equal(first.accountUid,second.accountUid);assert.ok(first.accountUid.startsWith('sb_'));
     assert.equal(first.phoneNumber,'+919000000000');
     assert.equal((await db.query('select count(*)::int as n from public.shop_members')).rows[0].n,0);
     await db.exec("select public.desii_save_profile('Fixture',null)");
     assert.equal((await db.query('select uid from public.customer_profiles')).rows[0].uid,first.accountUid);
   });
 });
 await t.test('trusted owner mapping preserves the old ID and permissions',async()=>{
   await as(db,'owner',async()=>{
     const value=(await db.query('select public.desii_provision_identity() as identity')).rows[0].identity;
     assert.equal(value.accountUid,'legacy-owner');
     assert.equal((await db.query("select desii_private.is_shop_member('qa-auth','owner') as allowed")).rows[0].allowed,true);
   });
 });
 await t.test('delivery membership cannot act as owner and unrelated users cannot see memberships',async()=>{
   await as(db,'rider',async()=>{
     assert.equal((await db.query("select desii_private.is_shop_member('qa-auth','owner') as allowed")).rows[0].allowed,false);
     assert.equal((await db.query("select desii_private.is_shop_member('qa-auth','delivery') as allowed")).rows[0].allowed,true);
   });
   await as(db,'other',async()=>{
     await db.exec('select public.desii_provision_identity()');
     assert.equal((await db.query('select count(*)::int as n from public.shop_members')).rows[0].n,0);
   });
 });
 await t.test('customers cannot write memberships or read private identity mappings',async()=>{
   await as(db,'customer',async()=>{
     await assert.rejects(db.exec("insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at) values('qa-auth','legacy-rider','owner',true,'client',now())"),e=>e.code==='42501');
   });
   await as(db,'customer',async()=>{
     await assert.rejects(db.query('select * from desii_private.auth_identity_map'),e=>e.code==='42501');
   });
 });
 await t.test('wrong issuer or token role cannot resolve the legacy owner',async()=>{
   for(const claims of [{iss:'https://securetoken.google.com/desi-bytes-dbc89'},
     {iss:'https://cxqulxxpaorglpwowaoq.supabase.co/auth/v1'},{role:'anon'}]){
     await as(db,'owner',async()=>{
       assert.equal((await db.query('select desii_private.application_uid() as uid')).rows[0].uid,null);
       await assert.rejects(db.query('select public.desii_provision_identity()'),e=>e.code==='42501');
     },claims);
   }
 });
 await t.test('banned and unconfirmed phones cannot provision an account',async()=>{
   await db.query('update auth.users set banned_until=now()+interval \'1 day\' where id=$1',[ids.other]);
   await as(db,'other',async()=>{await assert.rejects(db.query('select public.desii_provision_identity()'),e=>e.code==='42501');});
   await db.query('update auth.users set banned_until=null,phone_confirmed_at=null where id=$1',[ids.other]);
   await as(db,'other',async()=>{await assert.rejects(db.query('select public.desii_provision_identity()'),e=>e.code==='42501');});
 });
 await t.test('revoking membership takes effect without a new token',async()=>{
   await db.exec("update public.shop_members set active=false where uid='legacy-rider'");
   await as(db,'rider',async()=>{
     assert.equal((await db.query("select desii_private.is_shop_member('qa-auth','delivery') as allowed")).rows[0].allowed,false);
   });
 });
 await t.test('fail-closed rollback denies access while retaining identity mappings',async()=>{
   const before=(await db.query('select count(*)::int as n from desii_private.auth_identity_map')).rows[0].n;
   await db.exec(readFileSync(new URL('../supabase/staging/rollback_supabase_auth_identity.sql',import.meta.url),'utf8'));
   assert.equal((await db.query('select count(*)::int as n from desii_private.auth_identity_map')).rows[0].n,before);
   await as(db,'owner',async()=>{
     assert.equal((await db.query('select desii_private.application_uid() as uid')).rows[0].uid,null);
     await assert.rejects(db.query('select public.desii_provision_identity()'),e=>e.code==='42501');
   });
 });
});

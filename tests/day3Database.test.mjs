import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { menuEntity } from '../src/backend/firestore/mappers.ts';
import { validateCategory } from '../src/backend/validation.ts';
import { PGlite } from '@electric-sql/pglite';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('Day 3 staging seed and verified delivery grants retain RLS/identity isolation',async t=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,phone text,phone_confirmed_at timestamptz,email text,email_confirmed_at timestamptz,is_anonymous boolean default false,banned_until timestamptz,raw_user_meta_data jsonb default '{}');
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
 grant usage on schema auth to authenticated;create publication supabase_realtime;`);
 const manifest=JSON.parse(read('config/supabase/staging-migrations.json'));
 for(const m of manifest.migrations)await db.exec(read(m.file));
 await db.exec(read('supabase/staging/20261204000100_supabase_auth_identity.sql'));
 await db.exec("insert into public.shops(id,name,fulfillment_options) values('desi-bites-staging','Existing staging','{pickup,delivery}')");
 await db.exec(read('supabase/seeds/day3-synthetic.sql'));await db.exec(read('supabase/seeds/day3-synthetic.sql'));
 assert.equal((await db.query('select count(*)::int n from public.menu_items')).rows[0].n,8);
 for(const row of (await db.query('select * from public.menu_items')).rows){
  menuEntity(row.id,{name:row.name,categoryId:row.category_id,pricePaise:Number(row.price_paise),currency:'INR',imageAssetKey:row.image_asset_key,description:row.description,availabilityNote:row.availability_note,isVeg:row.is_veg,available:row.available,published:row.published,sortOrder:row.sort_order,revision:row.revision,createdAt:{seconds:1,nanoseconds:0},updatedAt:{seconds:1,nanoseconds:0}});
 }
 for(const row of (await db.query('select * from public.menu_categories')).rows)validateCategory({name:row.name,sortOrder:row.sort_order,isActive:row.is_active,imageAssetKey:row.image_asset_key,createdAt:{seconds:1,nanoseconds:0},updatedAt:{seconds:1,nanoseconds:0}});
 await db.exec(read('supabase/staging/20261205000300_verified_staff_contact.sql'));
 for(const [i,uid] of ['qa3-owner','qa3-customer-a','qa3-customer-b','qa3-agent'].entries()){
  const subject=`11111111-1111-4111-8111-${String(i+1).padStart(12,'0')}`;
  await db.query("insert into auth.users(id,phone,phone_confirmed_at) values($1,$2,now())",[subject,'91900000000'+i]);
  await db.query("insert into desii_private.auth_identity_map(auth_user_id,account_uid,source) values($1,$2,'operator_verified')",[subject,uid]);
 }
 async function as(i,fn){await db.exec('begin;set local role authenticated');await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({iss:'https://wfjsjsmbesykvvbcsqft.supabase.co/auth/v1',role:'authenticated',aud:'authenticated',sub:`11111111-1111-4111-8111-${String(i).padStart(12,'0')}`})]);try{await fn();}finally{await db.exec('rollback');}}
 await db.exec("insert into public.accounts(uid) values('qa3-email-agent'),('qa3-unverified');insert into auth.users(id,email,email_confirmed_at) values('22222222-2222-4222-8222-222222222222','agent@example.invalid',now()),('33333333-3333-4333-8333-333333333333','unverified@example.invalid',null);insert into desii_private.auth_identity_map(auth_user_id,account_uid,source) values('22222222-2222-4222-8222-222222222222','qa3-email-agent','operator_verified'),('33333333-3333-4333-8333-333333333333','qa3-unverified','operator_verified')");
 await t.test('owner can grant a verified mapped agent by email without a Firebase phone record',()=>as(1,async()=>{
  const r=await db.query("select public.desii_edit_staff('qa3-restaurant','AGENT@example.invalid','upsertStaff','QA Email Agent',true) as result");assert.equal(r.rows[0].result.data.email,'agent@example.invalid');
 }));
 await t.test('unknown email cannot be granted delivery access',()=>as(1,async()=>{await assert.rejects(db.query("select public.desii_edit_staff('qa3-restaurant','missing@example.invalid','upsertStaff','QA',true)"),e=>e.code==='23514');}));
 await t.test('unconfirmed email cannot be granted access',()=>as(1,async()=>{await assert.rejects(db.query("select public.desii_edit_staff('qa3-restaurant','qa3-unverified','upsertStaff','QA',true)"),e=>e.code==='23514');}));
 await t.test('customer reads own address and cannot see another customer',()=>as(2,async()=>{const rows=(await db.query('select uid from public.customer_addresses')).rows;assert.equal(rows.length,1);assert.equal(rows[0].uid,'qa3-customer-a');}));
 await t.test('customer cannot assign roles',()=>as(2,async()=>{await assert.rejects(db.query("select public.desii_edit_staff('qa3-restaurant','qa3-email-agent','upsertStaff','QA',true)"),e=>e.code==='42501');}));
 await t.test('delivery cannot edit catalog or owner team',()=>as(4,async()=>{await assert.rejects(db.query("select public.desii_delivery_team('qa3-restaurant')"),e=>e.code==='42501');}));
 await t.test('owner cannot manage another shop',()=>as(1,async()=>{await assert.rejects(db.query("select public.desii_delivery_team('desi-bites-staging')"),e=>e.code==='42501');}));
 }finally{await db.close();}
});

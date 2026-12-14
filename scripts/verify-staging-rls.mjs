// Opt-in hosted authorization test. Never sends SMS or touches production.
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { randomUUID, randomBytes, randomInt } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const ref='wfjsjsmbesykvvbcsqft',url=`https://${ref}.supabase.co`;
if(process.argv[2]!=='--run-staging-rls')throw Error('Explicit --run-staging-rls flag required.');
const env=parseEnv(readFileSync('.env.staging','utf8'));
assert.equal(env.EXPO_PUBLIC_SUPABASE_URL,url);
const run='qa_'+randomUUID().replaceAll('-','');
const shops=[run+'_shop',run+'_other'];
const orderIds=[run+'_assigned',run+'_unassigned',run+'_foreign'];
const options={auth:{persistSession:false,autoRefreshToken:false}};
const identities=[];const results=[];let admin;
const temporary=mkdtempSync(join(tmpdir(),'desii-rls-'));
function cli(args){
  const r=spawnSync('supabase',args,{encoding:'utf8',maxBuffer:4*1024*1024,timeout:90000});
  if(r.status!==0)throw Error('Staging CLI operation failed; private diagnostics suppressed.');
  return r.stdout;
}
function db(sql){
  const file=join(temporary,'fixture.sql');writeFileSync(file,sql,{mode:0o600});
  cli(['db','query',`--remote=${ref}`,'--yes','--output','json','--file',file]);
}
async function check(name,fn){await fn();results.push({name,passed:true});}
function ok(r){assert.equal(r.error,null);return r.data;}
async function deniedOrEmpty(query){const r=await query;if(r.error)assert.equal(r.error.code,'42501');else assert.deepEqual(r.data,[]);}
try{
  const raw=JSON.parse(cli(['projects','api-keys',`--remote=${ref}`,'--reveal','--output','json']));
  const keys=Array.isArray(raw)?raw:raw.api_keys??raw.keys??[];
  const key=keys.find(k=>k.name==='service_role')?.api_key;
  assert.ok(key&&!key.includes('*'));
  admin=createClient(url,key,options);
  for(const role of ['customer','otherCustomer','owner','delivery']){
    const password=randomBytes(32).toString('base64url')+'Aa1!';
    const phone='+919'+String(randomInt(0,1e9)).padStart(9,'0');
    const created=await admin.auth.admin.createUser({phone,password,phone_confirm:true,
      app_metadata:{desii_test_fixture:run},user_metadata:{role:'owner'}});
    assert.equal(created.error,null);
    const identity={id:created.data.user.id,role};identities.push(identity);
    const client=createClient(url,env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
    ok(await client.auth.signInWithPassword({phone,password}));
    identity.client=client;
    const mapping=ok(await client.rpc('desii_provision_identity'));
    identity.uid=mapping.accountUid;
    assert.equal(ok(await client.rpc('desii_provision_identity')).accountUid,identity.uid);
    ok(await client.rpc('desii_save_profile',{new_display_name:'Isolated '+role,new_default_address_id:null}));
    ok(await client.from('customer_addresses').insert({uid:identity.uid,id:run+'_address',label:'Other',
      address_line:'Isolated authorization fixture',area:'Test',city:'Test',pincode:'560001'}));
  }
  const [customer,other,owner,delivery]=identities;
  ok(await admin.from('shops').insert(shops.map(id=>({id,name:'Isolated RLS fixture',fulfillment_options:['delivery'],accepts_orders:false,delivery_enabled:false}))));
  ok(await admin.from('shop_members').insert([{shop_id:shops[0],uid:owner.uid,role:'owner',active:true,granted_by:run,granted_at:new Date().toISOString()},
    {shop_id:shops[0],uid:delivery.uid,role:'delivery',active:true,granted_by:run,granted_at:new Date().toISOString()}]));
  const now=new Date().toISOString();
  ok(await admin.from('menu_categories').insert(shops.map(shop_id=>({shop_id,id:run+'_category',name:'Private fixture',
    sort_order:0,is_active:false,image_asset_key:'fixture',created_at:now,updated_at:now}))));
  ok(await admin.from('menu_items').insert(shops.map(shop_id=>({shop_id,id:run+'_item',category_id:run+'_category',
    name:'Private fixture',description:'Authorization test only',price_paise:100,image_asset_key:'fixture',availability_note:'',
    is_veg:true,available:false,published:false,sort_order:0,revision:1,created_at:now,updated_at:now}))));
  ok(await admin.from('orders').insert(orderIds.map((id,i)=>({id,shop_id:shops[i===2?1:0],customer_uid:i===0?customer.uid:other.uid,
    fulfillment:'delivery',status:'cancelled',status_version:1,payment_status:'unpaid',subtotal_paise:100,
    discount_paise:0,delivery_fee_paise:0,total_paise:100,address_snapshot:{addressLine:'Isolated fixture'},created_at:now,updated_at:now}))));
  ok(await admin.from('delivery_assignments').insert({order_id:orderIds[0],shop_id:shops[0],partner_uid:delivery.uid,status:'assigned',status_version:1}));
  await check('anonymous access denied',async()=>{
    const anon=createClient(url,env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
    assert.ok((await anon.from('orders').select('id').in('id',orderIds)).error);
    assert.ok((await anon.rpc('desii_provision_identity')).error);
  });
  await check('customer profile and address isolation',async()=>{
    assert.deepEqual(ok(await customer.client.from('customer_profiles').select('uid').in('uid',identities.map(i=>i.uid))),[{uid:customer.uid}]);
    assert.deepEqual(ok(await customer.client.from('customer_addresses').select('uid').eq('id',run+'_address')),[{uid:customer.uid}]);
  });
  for(const [identity,expected] of [[customer,[orderIds[0]]],[other,[orderIds[1],orderIds[2]]],[owner,[orderIds[0],orderIds[1]]],[delivery,[orderIds[0]]]]){
    await check(identity.role+' order scope',async()=>{
      const rows=ok(await identity.client.from('orders').select('id').in('id',orderIds));
      assert.deepEqual(rows.map(r=>r.id).sort(),expected.sort());
    });
  }
  await check('delivery sees only assigned delivery record',async()=>{
    assert.deepEqual(ok(await delivery.client.from('delivery_assignments').select('order_id').in('order_id',orderIds)),[{order_id:orderIds[0]}]);
  });
  await check('owner management is restricted to authorized shop',async()=>{
    assert.deepEqual(ok(await owner.client.from('menu_items').select('shop_id').in('shop_id',shops)),[{shop_id:shops[0]}]);
    for(const identity of [customer,delivery])assert.deepEqual(ok(await identity.client.from('menu_items').select('id').in('shop_id',shops)),[]);
    const args={item_id:run+'_item',expected_revision:1,new_available:false,new_price_paise:200};
    ok(await owner.client.rpc('desii_update_menu_item',{...args,target_shop:shops[0]}));
    for(const identity of [owner,customer,delivery])assert.ok((await identity.client.rpc('desii_update_menu_item',{...args,target_shop:shops[1]})).error);
    assert.equal(ok(await admin.from('menu_items').select('price_paise').eq('shop_id',shops[1]).eq('id',run+'_item').single()).price_paise,100);
  });
  await check('customer metadata cannot grant membership',async()=>{
    assert.deepEqual(ok(await customer.client.from('shop_members').select('uid').in('shop_id',shops)),[]);
    assert.ok((await customer.client.from('shop_members').insert({shop_id:shops[0],uid:customer.uid,role:'owner',active:true,granted_by:customer.uid,granted_at:now})).error);
    await deniedOrEmpty(customer.client.from('shop_members').update({role:'owner'}).eq('uid',delivery.uid).eq('shop_id',shops[0]).select('uid'));
    await deniedOrEmpty(customer.client.from('shop_members').delete().eq('uid',owner.uid).eq('shop_id',shops[0]).select('uid'));
  });
  await check('cross-customer writes cannot change data',async()=>{
    await deniedOrEmpty(customer.client.from('customer_profiles').update({display_name:'Unauthorized'}).eq('uid',other.uid).select('uid'));
    await deniedOrEmpty(customer.client.from('customer_addresses').update({city:'Unauthorized'}).eq('uid',other.uid).eq('id',run+'_address').select('id'));
    await deniedOrEmpty(customer.client.from('customer_addresses').delete().eq('uid',other.uid).eq('id',run+'_address').select('id'));
    assert.ok((await customer.client.from('customer_addresses').insert({uid:other.uid,id:run+'_forbidden',label:'Other',address_line:'Forbidden',area:'Test',city:'Test',pincode:'560001'})).error);
    assert.equal(ok(await admin.from('customer_profiles').select('display_name').eq('uid',other.uid).single()).display_name,'Isolated otherCustomer');
    assert.equal(ok(await admin.from('customer_addresses').select('city').eq('uid',other.uid).eq('id',run+'_address').single()).city,'Test');
  });
  await check('direct order writes denied for all app roles',async()=>{
    for(const identity of [customer,owner,delivery]){
      const insert=await identity.client.from('orders').insert({id:run+'_forbidden',shop_id:shops[0],customer_uid:identity.uid,
        fulfillment:'pickup',status:'cancelled',status_version:1,payment_status:'unpaid',subtotal_paise:100,
        discount_paise:0,delivery_fee_paise:0,total_paise:100,created_at:now,updated_at:now});
      assert.equal(insert.error?.code,'42501');
      await deniedOrEmpty(identity.client.from('orders').update({status:'accepted'}).eq('id',orderIds[0]).select('id'));
      await deniedOrEmpty(identity.client.from('orders').delete().eq('id',orderIds[0]).select('id'));
    }
    assert.equal(ok(await admin.from('orders').select('status').eq('id',orderIds[0]).single()).status,'cancelled');
  });
  await check('revoked delivery membership loses access with existing token',async()=>{
    ok(await admin.from('shop_members').update({active:false}).eq('shop_id',shops[0]).eq('uid',delivery.uid));
    assert.deepEqual(ok(await delivery.client.from('orders').select('id').in('id',orderIds)),[]);
  });
  await check('session refresh and logout revoke refresh token',async()=>{
    const refreshed=ok(await customer.client.auth.refreshSession());
    const token=refreshed.session.refresh_token;
    ok(await customer.client.auth.signOut({scope:'global'}));
    assert.ok((await customer.client.auth.refreshSession({refresh_token:token})).error);
  });
}catch{
  process.exitCode=1;results.push({name:'hosted authorization suite',passed:false,detail:'Private diagnostic output suppressed.'});
}finally{
  // IDs are generated locally from UUIDs, not caller input. Remove only this run.
  try{
    if(identities.length){
      const ids=identities.map(i=>`'${i.id}'`).join(',');
      const uids=identities.filter(i=>i.uid).map(i=>`'${i.uid}'`).join(',');
      const orders=[...orderIds,run+'_forbidden'].map(i=>`'${i}'`).join(',');
      db(`begin;
        delete from desii_private.notification_deliveries where event_id in
          (select id from desii_private.notification_outbox where order_id in (${orders}));
        delete from desii_private.notification_outbox where order_id in (${orders});
        delete from public.order_change_events where order_id in (${orders});
        delete from public.delivery_assignments where order_id in (${orders});
        delete from public.orders where id in (${orders});
        delete from public.shop_members where shop_id in ('${shops[0]}','${shops[1]}');
        delete from public.menu_items where shop_id in ('${shops[0]}','${shops[1]}');
        delete from public.menu_categories where shop_id in ('${shops[0]}','${shops[1]}');
        delete from public.shops where id in ('${shops[0]}','${shops[1]}');
        ${uids?`delete from public.customer_profiles where uid in (${uids}); delete from public.customer_addresses where uid in (${uids});`:''}
        delete from desii_private.auth_identity_map where auth_user_id in (${ids});
        ${uids?`delete from public.accounts where uid in (${uids});`:''}
        commit;`);
      for(const identity of identities)assert.equal((await admin.auth.admin.deleteUser(identity.id)).error,null);
      assert.deepEqual(ok(await admin.from('shops').select('id').in('id',shops)),[]);
      if(identities.some(i=>i.uid))assert.deepEqual(ok(await admin.from('accounts').select('uid').in('uid',identities.filter(i=>i.uid).map(i=>i.uid))),[]);
    }
    results.push({name:'isolated fixture cleanup',passed:true});
  }catch{process.exitCode=1;results.push({name:'fixture cleanup',passed:false,detail:'Operator review required; preserve identities until cleanup is verified.',fixtureRun:run});}
  rmSync(temporary,{recursive:true,force:true});
}
console.log(JSON.stringify({project:ref,realSmsSent:false,realOtpVerified:false,sessionSource:'administrator-created isolated fixtures',results},null,2));

import { readFileSync,writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { requireDemoTarget, DEMO_PROJECT } from '../src/staging/demoPolicy.ts';
const env=parseEnv(readFileSync('.env.staging','utf8'));requireDemoTarget(env.EXPO_PUBLIC_DESII_ENVIRONMENT,env.EXPO_PUBLIC_SUPABASE_URL,'1');
const credentials=JSON.parse(readFileSync('.env.staging.demo-accounts.json','utf8'));
if(credentials.project!==DEMO_PROJECT)throw Error('Staging credentials required');
const report={project:DEMO_PROJECT,providerIssuedSessions:true,checks:[],tokenExpiryElapsedTested:false,ordersCreated:0,productionMutated:false};
const sessions=[];
const client=()=>createClient(env.EXPO_PUBLIC_SUPABASE_URL,env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
async function check(name,fn){try{await fn();report.checks.push({name,status:'passed'});}catch{report.checks.push({name,status:'failed'});}}
function assert(v){if(!v)throw Error('Assertion failed');}
try{
 for(const account of credentials.accounts){
  const c=client();const login=await c.auth.signInWithPassword({email:account.email,password:account.password});
  if(login.error||!login.data.session)throw Error('Genuine staging sign-in failed; sensitive details withheld.');
  const session=login.data.session;sessions.push({account,c,session});
  await check(account.id+': provider user and identity mapping',async()=>{
   const user=await c.auth.getUser();assert(!user.error&&user.data.user.id===account.authUserId);
   const result=await c.rpc('desii_provision_identity');assert(!result.error&&result.data.accountUid===account.uid);
   assert(session.expires_at>Math.floor(Date.now()/1000));
  });
  await check(account.id+': own profile and identity ownership',async()=>{
   const result=await c.from('customer_profiles').select('uid').eq('uid',account.uid);assert(!result.error&&result.data.length===1);
   const cross=await c.from('customer_profiles').select('uid').neq('uid',account.uid);assert(!cross.error&&cross.data.length===0);
  });
  await check(account.id+': role escalation and private map denied',async()=>{
   const result=await c.from('shop_members').insert({shop_id:'qa3-restaurant',uid:account.uid,role:'owner',active:true,granted_by:'frontend'});assert(!!result.error);
   const map=await c.schema('desii_private').from('staging_demo_identities').select('*');assert(!!map.error);
  });
  await check(account.id+': direct order insert is rejected by RLS',async()=>{
   const result=await c.from('orders').insert({id:`qa3-forbidden-${randomUUID()}`,shop_id:`qa3-forbidden-shop-${randomUUID()}`,
    customer_uid:account.uid,fulfillment:'pickup',status:'cancelled',status_version:1,payment_status:'unpaid',
    subtotal_paise:100,discount_paise:0,delivery_fee_paise:0,total_paise:100,address_snapshot:{},
    created_at:new Date().toISOString(),updated_at:new Date().toISOString()});
   assert(result.error?.code==='42501');
  });
  await check(account.id+': menu and scoped order read',async()=>{
   const menu=await c.from('menu_items').select('id').eq('shop_id',account.shop??'qa3-restaurant');assert(!menu.error&&menu.data.length===4);
   const orders=await c.from('orders').select('id');assert(!orders.error&&orders.data.length===0);
  });
  if(account.role==='owner'){
   await check(account.id+': own management and cross-shop denial',async()=>{
    const team=await c.rpc('desii_delivery_team',{target_shop:account.shop});assert(!team.error&&team.data.length>=1);
    const other=await c.rpc('desii_delivery_team',{target_shop:account.shop==='qa3-restaurant'?'desi-bites-staging':'qa3-restaurant'});assert(!!other.error);
    const counts=await c.rpc('desii_order_counts',{target_shop:account.shop,period:'today'});assert(!counts.error);
   });
   await check(account.id+': staff access is scoped to the authorized shop',async()=>{
    const team=await c.rpc('desii_delivery_team',{target_shop:account.shop});assert(!team.error&&Array.isArray(team.data));
    const other=await c.rpc('desii_delivery_team',{target_shop:account.shop==='qa3-restaurant'?'desi-bites-staging':'qa3-restaurant'});
    assert(!!other.error);
   });
  }else if(account.role==='delivery'){
   await check(account.id+': delivery membership and destinations',async()=>{
    const member=await c.from('shop_members').select('uid,role,shop_id,active').eq('uid',account.uid);assert(!member.error&&member.data.length===1&&member.data[0].role==='delivery'&&member.data[0].active);
    const destinations=await c.rpc('desii_delivery_destinations',{target_shop:account.shop});assert(!destinations.error&&Array.isArray(destinations.data));
    const team=await c.rpc('desii_delivery_team',{target_shop:account.shop});assert(!!team.error);
   });
  }else{
   await check(account.id+': profile/address CRUD and cross-account denial',async()=>{
    const address_id='qa3-demo-api-address-'+randomUUID();
    const saved=await c.rpc('desii_save_address',{address_id,address_label:'Home',line:'Synthetic API Test Address',address_area:'Test Area',address_city:'Test City',postal_code:'560001',instructions:'Synthetic staging only'});assert(!saved.error);
    const rows=await c.from('customer_addresses').select('uid,id').eq('id',address_id);assert(!rows.error&&rows.data.length===1&&rows.data[0].uid===account.uid);
    const cross=await c.from('customer_addresses').select('uid,id').neq('uid',account.uid);assert(!cross.error&&cross.data.length===0);
    const escalated=await c.from('customer_addresses').insert({uid:account.id==='customer1'?'qa3-customer-b':'qa3-customer-a',id:'qa3-demo-forbidden',label:'Home',address_line:'Synthetic',area:'Test',city:'Test',pincode:'560001'});assert(!!escalated.error);
    const remove=await c.from('customer_addresses').delete().eq('uid',account.uid).eq('id',address_id);assert(!remove.error);
    const team=await c.rpc('desii_delivery_team',{target_shop:'qa3-restaurant'});assert(!!team.error);
   });
  }
  await check(account.id+': session refresh',async()=>{
   const refreshed=await c.auth.refreshSession();assert(!refreshed.error&&refreshed.data.session.user.id===account.authUserId);
   const mapping=await c.rpc('desii_provision_identity');assert(!mapping.error&&mapping.data.accountUid===account.uid);
   if(account.role==='owner'){
    const team=await c.rpc('desii_delivery_team',{target_shop:account.shop});assert(!team.error&&Array.isArray(team.data));
    const foreign=await c.rpc('desii_delivery_team',{target_shop:account.shop==='qa3-restaurant'?'desi-bites-staging':'qa3-restaurant'});assert(!!foreign.error);
   }else if(account.role==='delivery'){
    const destinations=await c.rpc('desii_delivery_destinations',{target_shop:account.shop});assert(!destinations.error&&Array.isArray(destinations.data));
    const team=await c.rpc('desii_delivery_team',{target_shop:account.shop});assert(!!team.error);
   }else{
    const team=await c.rpc('desii_delivery_team',{target_shop:'qa3-restaurant'});assert(!!team.error);
   }
  });
 }
 const first=sessions[0];
 await check('Expired demo allowlist blocks real authenticated identity then restores',async()=>{
  const target=sessions.find(x=>x.account.id==='agent2');
  function sql(text){const r=spawnSync('supabase',['db','query','--remote='+DEMO_PROJECT,'--yes','--output','json','--',text],{encoding:'utf8',timeout:30000});assert(r.status===0);return JSON.parse(r.stdout).rows;}
  const before=sql(`select expires_at from desii_private.staging_demo_identities where auth_user_id='${target.account.authUserId}'::uuid`)[0].expires_at;
  try {
   sql(`update desii_private.staging_demo_identities set expires_at=now()-interval '1 second' where auth_user_id='${target.account.authUserId}'::uuid`);
   const denied=await target.c.rpc('desii_provision_identity');assert(!!denied.error);
   const rows=await target.c.from('customer_profiles').select('uid').eq('uid',target.account.uid);assert(!rows.error&&rows.data.length===0);
  }finally{sql(`update desii_private.staging_demo_identities set expires_at='${before.replaceAll("'", "''")}'::timestamptz where auth_user_id='${target.account.authUserId}'::uuid`);}
  assert(!(await target.c.rpc('desii_provision_identity')).error);
 });
 await check('Invalid password rejected',async()=>{
  const result=await client().auth.signInWithPassword({email:first.account.email,password:'invalid-'+Date.now()});assert(!!result.error&&!result.data.session);
 });
 await check('Anonymous identity provisioning denied',async()=>{const result=await client().rpc('desii_provision_identity');assert(!!result.error);});
 await check('Invalid bearer rejected',async()=>{
  const response=await fetch(env.EXPO_PUBLIC_SUPABASE_URL+'/rest/v1/customer_profiles?select=uid',{headers:{apikey:env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer invalid'}});assert(response.status===401);
 });
 await check('Production REST rejects genuine staging JWT',async()=>{
  const keys=spawnSync('supabase',['projects','api-keys','--remote=cxqulxxpaorglpwowaoq','--output','json'],{encoding:'utf8',timeout:60000});
  const publicKey=JSON.parse(keys.stdout).find(k=>k.name==='anon')?.api_key;assert(keys.status===0&&publicKey);
  const response=await fetch('https://cxqulxxpaorglpwowaoq.supabase.co/rest/v1/customer_profiles?select=uid',{headers:{apikey:publicKey,Authorization:'Bearer '+first.session.access_token}});assert(response.status===401);
  report.productionStagingTokenHttpStatus=response.status;
 });
 for(const {account,c} of sessions)await check(account.id+': logout clears local session and invalidates refresh',async()=>{
  const before=(await c.auth.getSession()).data.session;assert(before);
  const out=await c.auth.signOut({scope:'local'});assert(!out.error&&!(await c.auth.getSession()).data.session);
  const reuse=await client().auth.refreshSession({refresh_token:before.refresh_token});assert(!!reuse.error&&!reuse.data.session);
 });
}finally{
 await Promise.allSettled(sessions.map(({c})=>c.auth.signOut({scope:'local'})));
 report.passed=report.checks.filter(x=>x.status==='passed').length;report.failed=report.checks.filter(x=>x.status==='failed').length;
 writeFileSync('docs/staging-demo-hosted-results.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,failed:report.failed,failedChecks:report.checks.filter(x=>x.status==='failed').map(x=>x.name),tokensLogged:false}));
 if(report.failed)process.exitCode=1;
}

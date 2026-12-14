import { readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { requireDemoTarget, DEMO_PROJECT } from '../src/staging/demoPolicy.ts';
const [project, apply] = process.argv.slice(2);
if (project !== DEMO_PROJECT || apply !== '--apply-staging') throw Error('Explicit staging project and --apply-staging required. Production rejected.');
const env = parseEnv(readFileSync('.env.staging','utf8'));
requireDemoTarget(env.EXPO_PUBLIC_DESII_ENVIRONMENT,env.EXPO_PUBLIC_SUPABASE_URL,'1');
function query(sql, readOnly=false) {
 const r=spawnSync('supabase',['db','query','--remote='+project,...(readOnly?['--read-only']:['--yes']),'--output','json','--',sql],{encoding:'utf8',timeout:45000});
 if(r.status!==0) throw Error('Staging SQL operation failed; raw diagnostics withheld.');
 try { return JSON.parse(r.stdout).rows; } catch { throw Error('Invalid staging SQL response.'); }
}
const marker=query("select exists(select 1 from public.shops where id='desi-bites-staging') and not exists(select 1 from public.shops where id='desi-bites-cafe') as staging",true);
if(marker?.[0]?.staging!==true)throw Error('Staging database marker failed.');
// Key remains in this server-side process only, never persisted or logged.
const keys=spawnSync('supabase',['projects','api-keys','--project-ref',project,'--output','json'],{encoding:'utf8',timeout:30000});
let service;try{service=JSON.parse(keys.stdout).find(k=>k.name==='service_role')?.api_key;}catch{}
if(keys.status!==0||!service)throw Error('Trusted staging Admin API access unavailable.');
const admin=createClient(env.EXPO_PUBLIC_SUPABASE_URL,service,{auth:{persistSession:false,autoRefreshToken:false}});
const path='.env.staging.demo-accounts.json';
const saved=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{project,accounts:[]};
if(saved.project!==project)throw Error('Credential store project differs.');
const persist=()=>{writeFileSync(path,JSON.stringify(saved,null,2)+'\n',{mode:0o600});chmodSync(path,0o600);};
const specs=[
 ['customer1','qa3-customer-a','customer',null,'Customer 1'],['customer2','qa3-customer-b','customer',null,'Customer 2'],
 ['owner1','qa3-owner','owner','qa3-restaurant','Restaurant Owner 1'],['owner2','qa3-owner-b','owner','desi-bites-staging','Restaurant Owner 2'],
 ['agent1','qa3-agent','delivery','qa3-restaurant','Delivery Agent 1'],['agent2','qa3-agent-b','delivery','desi-bites-staging','Delivery Agent 2'],
];
for(const [id,uid,role,shop,label] of specs){
 let item=saved.accounts.find(a=>a.id===id);
 if(!item){
  const email=id+'@demo.desi-bites.invalid',password=randomBytes(30).toString('base64url');
  const result=await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{staging_demo:true},user_metadata:{display_name:label}});
  if(result.error||!result.data.user)throw Error('Admin test account creation failed; no credentials logged.');
  item={id,uid,role,shop,email,password,authUserId:result.data.user.id};saved.accounts.push(item);persist();
 } else {
  const result=await admin.auth.admin.getUserById(item.authUserId);
  if(result.error||result.data.user.email!==item.email||!result.data.user.app_metadata.staging_demo)throw Error('Existing synthetic identity verification failed.');
 }
}
query(readFileSync('supabase/staging/20261205000400_temporary_demo_auth.sql','utf8'));
const quote=s=>"'"+String(s).replaceAll("'","''")+"'";
let sql='begin;\n';
for(const item of saved.accounts){
 sql+=`insert into public.accounts(uid) values(${quote(item.uid)}) on conflict do nothing;\n`;
 sql+=`insert into public.customer_profiles(uid,display_name) values(${quote(item.uid)},${quote(specs.find(s=>s[0]===item.id)[4])}) on conflict do nothing;\n`;
 sql+=`do $$ begin if exists(select 1 from desii_private.auth_identity_map where (auth_user_id=${quote(item.authUserId)}::uuid and account_uid<>${quote(item.uid)}) or (account_uid=${quote(item.uid)} and auth_user_id<>${quote(item.authUserId)}::uuid)) then raise exception 'Identity collision; refusing reassignment'; end if; end $$;\n`;
 sql+=`insert into desii_private.auth_identity_map(auth_user_id,account_uid,source) values(${quote(item.authUserId)},${quote(item.uid)},'operator_verified') on conflict do nothing;\n`;
 sql+=`insert into desii_private.staging_demo_identities(auth_user_id) values(${quote(item.authUserId)}) on conflict do nothing;\n`;
 if(item.shop)sql+=`insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at) values(${quote(item.shop)},${quote(item.uid)},${quote(item.role)},true,'staging-demo-operator',now()) on conflict do nothing;\n`;
}
sql+='commit;';query(sql);
const report={project,provider:'Supabase Auth email/password',accountIds:saved.accounts.map(({id,uid,role,shop})=>({id,uid,role,shop})),expiresInDays:7,productionChanged:false,credentialsLocation:path,emailDeliveryTested:false};
writeFileSync('docs/staging-demo-provisioning.json',JSON.stringify(report,null,2)+'\n');
console.log('Six synthetic provider accounts and trusted mappings ready. Credentials saved in ignored owner-only local file; no passwords or tokens printed.');

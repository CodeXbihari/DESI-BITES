import {readFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';import {createClient} from '@supabase/supabase-js';
const project='wfjsjsmbesykvvbcsqft';
if(process.argv[2]!==project||process.argv[3]!=='--apply-staging')throw Error('Exact staging target and --apply-staging required.');
const saved=JSON.parse(readFileSync('.env.staging.demo-accounts.json','utf8'));if(saved.project!==project)throw Error('Staging account store required.');
const disabled=spawnSync('supabase',['db','query','--remote='+project,'--yes','--output','json','--','update desii_private.staging_demo_identities set enabled=false'],{encoding:'utf8',timeout:30000});
if(disabled.status!==0)throw Error('Could not disable staging demo identity access.');
const keys=spawnSync('supabase',['projects','api-keys','--project-ref',project,'--output','json'],{encoding:'utf8',timeout:30000});
const key=JSON.parse(keys.stdout).find(k=>k.name==='service_role')?.api_key;if(!key)throw Error('Trusted staging Admin API required.');
const admin=createClient('https://'+project+'.supabase.co',key,{auth:{persistSession:false,autoRefreshToken:false}});
for(const item of saved.accounts){
 const checked=await admin.auth.admin.getUserById(item.authUserId);
 if(checked.error||!checked.data.user.app_metadata.staging_demo||checked.data.user.email!==item.email)throw Error('Refusing to change a non-demo user.');
 const result=await admin.auth.admin.updateUserById(item.authUserId,{ban_duration:'876000h'});if(result.error)throw Error('Demo user ban failed; app access remains disabled.');
}
console.log('Staging demo application access disabled and synthetic Auth users banned; records preserved.');

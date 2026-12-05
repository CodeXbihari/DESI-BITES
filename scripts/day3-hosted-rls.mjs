import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
const ref='wfjsjsmbesykvvbcsqft';
const sql=readFileSync('supabase/tests/day3/hosted-role-isolation.sql','utf8');
const r=spawnSync('supabase',['db','query','--remote='+ref,'--output','json','--yes','--',sql],{encoding:'utf8',timeout:45000});
const report={project:ref,databaseRoleTest:{status:'blocked',reason:'No result; inspect trusted SQL access or existing confirmed mapping'},jwtSessionTested:false};
try{if(r.status===0)report.databaseRoleTest={status:'passed',rows:JSON.parse(r.stdout).rows};}catch{}
const env=parseEnv(readFileSync('.env.staging','utf8'));
if(env.EXPO_PUBLIC_SUPABASE_URL!==`https://${ref}.supabase.co`)throw Error('Staging target mismatch');
try{
 const response=await fetch(`${env.EXPO_PUBLIC_SUPABASE_URL}/rest/v1/customer_addresses?select=id&limit=1`,{headers:{apikey:env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY},signal:AbortSignal.timeout(15000)});
 const body=await response.json();report.anonymousApi={httpStatus:response.status,privateDataDenied:[401,403].includes(response.status)||(response.ok&&Array.isArray(body)&&body.length===0)};
}catch{report.anonymousApi={status:'unavailable'};}
writeFileSync('docs/day3-hosted-rls.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));

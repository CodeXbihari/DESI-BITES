import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const target='wfjsjsmbesykvvbcsqft';
const files={seed:'supabase/seeds/day3-synthetic.sql',staff:'supabase/staging/20261205000300_verified_staff_contact.sql'};
const [operation,project,apply]=process.argv.slice(2);
if(!files[operation]||project!==target) throw Error('Choose seed or staff and the exact approved staging project. Production is rejected.');
const sql=readFileSync(new URL('../'+files[operation],import.meta.url),'utf8');
if(apply!=='--apply-staging') { console.log(JSON.stringify({project,operation,file:files[operation],applied:false})); }
else {
 const verified=spawnSync('supabase',['db','query','--remote='+target,'--read-only','--output','json','--',"select exists(select 1 from public.shops where id='desi-bites-staging') as staging_shop"],{encoding:'utf8'});
 let rows;try{rows=JSON.parse(verified.stdout).rows;}catch{}
 if(verified.status!==0||rows?.[0]?.staging_shop!==true)throw Error('Staging target/shop verification failed.');
 const result=spawnSync('supabase',['db','query','--remote='+target,'--yes','--output','json','--',sql],{encoding:'utf8'});
 if(result.status!==0) { console.error('Staging operation failed. Raw diagnostics withheld.');process.exitCode=1; }
 else console.log(JSON.stringify({project,operation,applied:true,productionChanged:false}));
}

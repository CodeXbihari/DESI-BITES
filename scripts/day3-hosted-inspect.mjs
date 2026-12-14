import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const targets=['wfjsjsmbesykvvbcsqft','cxqulxxpaorglpwowaoq'];
const queries={
 column_details:"select table_schema,table_name,column_name,data_type,is_nullable,md5(coalesce(column_default,'')) default_hash from information_schema.columns where table_schema in ('public','desii_private') order by table_schema,table_name,ordinal_position",
 constraint_details:"select n.nspname schema,c.conname,c.contype,md5(pg_get_constraintdef(c.oid)) definition_hash from pg_constraint c join pg_namespace n on n.oid=c.connamespace where n.nspname in ('public','desii_private') order by n.nspname,c.conname",
 index_details:"select schemaname,tablename,indexname,md5(indexdef) definition_hash from pg_indexes where schemaname in ('public','desii_private') order by schemaname,indexname",
 function_details:"select n.nspname schema,p.proname,pg_get_function_identity_arguments(p.oid) arguments,md5(pg_get_functiondef(p.oid)) definition_hash from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','desii_private') and p.prokind='f' order by n.nspname,p.proname,arguments",
 tables:"select schemaname,count(*)::int tables,count(*) filter(where rowsecurity)::int rls_enabled from pg_tables where schemaname in ('public','desii_private') group by schemaname order by schemaname",
 columns:"select table_schema,count(*)::int columns from information_schema.columns where table_schema in ('public','desii_private') group by table_schema order by table_schema",
 policies:"select schemaname,tablename,policyname,cmd,md5(coalesce(qual,'')||coalesce(with_check,'')) policy_hash from pg_policies where schemaname in ('public','storage') order by schemaname,tablename,policyname",
 constraints:"select n.nspname schema,count(*)::int constraints from pg_constraint c join pg_namespace n on n.oid=c.connamespace where n.nspname in ('public','desii_private') group by n.nspname order by n.nspname",
 indexes:"select schemaname,count(*)::int indexes from pg_indexes where schemaname in ('public','desii_private') group by schemaname order by schemaname",
 functions:"select n.nspname schema,count(*)::int functions,md5(string_agg(pg_get_functiondef(p.oid),'|' order by p.proname,p.oid)) definitions_hash from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','desii_private') and p.prokind='f' group by n.nspname order by n.nspname",
 triggers:"select event_object_schema,count(*)::int triggers from information_schema.triggers where event_object_schema in ('public','desii_private') group by event_object_schema order by event_object_schema",
 storage:"select count(*)::int buckets,count(*) filter(where public)::int public_buckets from storage.buckets",
 counts:"select (select count(*) from public.menu_items)::int menu_items,(select count(*) from public.shops)::int shops,(select count(*) from public.accounts)::int accounts,(select count(*) from public.orders)::int orders",
 migrations:"select version from supabase_migrations.schema_migrations where version<>'20261202000500' order by version",
};
const report={observedOn:new Date().toISOString(),projects:{}};
for(const ref of targets){
 report.projects[ref]={};
 for(const [name,sql] of Object.entries(queries)){
  const r=spawnSync('supabase',['db','query','--remote='+ref,'--read-only','--output','json','--',sql],{encoding:'utf8',timeout:45000});
  try{report.projects[ref][name]=r.status===0?JSON.parse(r.stdout).rows:{status:'unavailable'};}catch{report.projects[ref][name]={status:'unavailable'};}
 }
 const r=spawnSync('supabase',['functions','list','--project-ref',ref,'-o','json'],{encoding:'utf8',timeout:30000});
 try{report.projects[ref].edge=JSON.parse(r.stdout).map(({slug,version,status})=>({slug,version,status}));}catch{report.projects[ref].edge={status:'unavailable'};}
}
writeFileSync('docs/day3-hosted-comparison.json',JSON.stringify(report,null,2)+'\n');
console.log('Read-only metadata comparison saved; no user records or secret values exported.');

import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
import test from 'node:test';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';
test('staging mutation launcher rejects production before any remote operation',()=>{
 const r=spawnSync(process.execPath,['scripts/day3-staging-operation.mjs','seed','cxqulxxpaorglpwowaoq','--apply-staging'],{encoding:'utf8'});
 assert.notEqual(r.status,0);assert.match(r.stderr,/Production is rejected/);
});
test('release manifest refuses artifact output from a dirty source fixture',()=>{
 const root=mkdtempSync(join(tmpdir(),'desii-release-fixture-'));
 try{
  for(const args of [['init','-q'],['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','--allow-empty','-qm','Fixture']]){
   const result=spawnSync('git',args,{cwd:root,encoding:'utf8'});assert.equal(result.status,0,result.stderr);
  }
  writeFileSync(join(root,'package-lock.json'),'{}');
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/release-manifest.mjs',import.meta.url)),'staging',join(root,'release.json')],{cwd:root,encoding:'utf8'});
  assert.notEqual(r.status,0);assert.match(r.stderr,/dirty workspace/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

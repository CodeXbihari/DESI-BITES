import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const tar=require('tar');
test('patched tar supports Firebase archive creation and node-gyp filtered header extraction',async()=>{
 const root=await mkdtemp(join(tmpdir(),'desii-tar-compat-'));
 try{
  await mkdir(join(root,'input','package'),{recursive:true});await mkdir(join(root,'output'));
  await writeFile(join(root,'input','package','node.h'),'synthetic header');await writeFile(join(root,'input','package','ignored.txt'),'not a header');
  await tar.create({gzip:true,file:join(root,'archive.tgz'),cwd:join(root,'input'),portable:true},['package']);
  const seen=[];await tar.extract({file:join(root,'archive.tgz'),cwd:join(root,'output'),strip:1,filter:(name,entry)=>{seen.push([name,entry.type]);return name.endsWith('.h');}});
  assert.equal(await readFile(join(root,'output','node.h'),'utf8'),'synthetic header');
  await assert.rejects(readFile(join(root,'output','ignored.txt')),e=>e.code==='ENOENT');assert.ok(seen.length>=2);
 }finally{await rm(root,{recursive:true,force:true});}
});

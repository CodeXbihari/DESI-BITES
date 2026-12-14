import test from 'node:test';
import assert from 'node:assert/strict';
import {createSecureSessionStorage} from '../src/services/secureSessionStorage.ts';
function fixture(){const values=new Map();let fail=false;return {values,setFail:value=>fail=value,
  secure:{getItemAsync:async k=>values.get(k)??null,setItemAsync:async(k,v)=>{if(fail)throw new Error('Storage unavailable');values.set(k,v);},deleteItemAsync:async k=>values.delete(k)}};}
test('large Unicode sessions are chunked and restored from encrypted storage only',async()=>{
 const f=fixture(),storage=createSecureSessionStorage(f.secure,'staging');
 const value=JSON.stringify({session:'synthetic'.repeat(3000),name:'देसी'});
 await storage.setItem('auth',value);
 assert.equal(await storage.getItem('auth'),value);
 assert.ok([...f.values.values()].every(v=>v.length<=1800));
 const restored=createSecureSessionStorage(f.secure,'staging');assert.equal(await restored.getItem('auth'),value);
 await storage.removeItem('auth');assert.equal(await storage.getItem('auth'),null);
});
test('separate keys/environments cannot overwrite one another',async()=>{
 const f=fixture(),a=createSecureSessionStorage(f.secure,'staging'),b=createSecureSessionStorage(f.secure,'production');
 await a.setItem('auth','one');await a.setItem('user','two');await b.setItem('auth','three');
 assert.equal(await a.getItem('auth'),'one');assert.equal(await a.getItem('user'),'two');assert.equal(await b.getItem('auth'),'three');
});
test('failed writes retain the previous complete session',async()=>{
 const f=fixture(),storage=createSecureSessionStorage(f.secure,'staging');
 await storage.setItem('auth','previous');f.setFail(true);
 await assert.rejects(storage.setItem('auth','new'),/unavailable/);f.setFail(false);
 assert.equal(await storage.getItem('auth'),'previous');
});

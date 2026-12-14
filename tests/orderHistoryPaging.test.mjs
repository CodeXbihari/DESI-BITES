import test from 'node:test';
import assert from 'node:assert/strict';
import { readOrderHistoryPage } from '../src/backend/supabase/orderHistory.ts';
import { createSupabaseRepositories } from '../src/backend/supabase/repositories.ts';
function harness(count=137) {
  const calls=[];
  const rows=Array.from({length:count},(_,i)=>({order_id:'order-a',version:i+1,
    from_status:i?'placed':null,to_status:'placed',actor_uid:'customer-a',actor_role:'customer',created_at:'2026-12-05T00:00:00Z'}));
  let after=0,limit=0;
  const query={select(){return this;},eq(k,v){calls.push([k,v]);return this;},
    gt(k,v){after=v;return this;},order(){return this;},limit(v){limit=v;return this;},
    then(ok){return Promise.resolve({data:rows.filter(r=>r.version>after).slice(0,limit),error:null}).then(ok);}};
  return {client:{from(table){assert.equal(table,'order_status_history');return query;}},calls};
}
test('owner history pages use a version cursor without duplicates or truncation',async()=>{
 const {client,calls}=harness();let after=0;const versions=[];
 for(let i=0;i<10;i++) { const page=await readOrderHistoryPage(client,'order-a',after,25);
 versions.push(...page.history.map(x=>x.data.statusVersion));if(!page.more)break;after=versions.at(-1); }
 assert.deepEqual(versions,Array.from({length:137},(_,i)=>i+1));
 assert.ok(calls.every(([key,value])=>key==='order_id'&&value==='order-a'));
});
test('customer history includes events beyond the former 100-row cap',async()=>{
 const {client}=harness(); const {repository}=createSupabaseRepositories(client,'customer-a',()=> 'customer-a');
 assert.equal((await repository.orders.history('order-a')).length,137);
});
test('empty history, invalid cursors, backend failure and session changes fail correctly',async()=>{
 const {client}=harness(0);assert.deepEqual(await readOrderHistoryPage(client,'order-a'),{history:[],more:false});
 await assert.rejects(readOrderHistoryPage(client,'order-a',-1));
 await assert.rejects(readOrderHistoryPage(client,'order-a',0,101));
 let count=0;await assert.rejects(readOrderHistoryPage(client,'order-a',0,25,()=>{if(++count===2)throw Error('Sign-in changed');}),/Sign-in changed/);
 client.from=()=>({select(){return this;},eq(){return this;},gt(){return this;},order(){return this;},limit:async()=>({data:null,error:{code:'42501',message:'Access denied'}})});
 await assert.rejects(readOrderHistoryPage(client,'order-a'),e=>e.code==='42501');
});

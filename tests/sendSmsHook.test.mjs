import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {createSendSmsHandler} from '../supabase/functions/desii-send-sms/handler.ts';
const secret=Buffer.alloc(32,7);
const config={hookSecret:'v1,whsec_'+secret.toString('base64'),authKey:'synthetic-server-key',
  templateId:'synthetic-template',phoneDigestKey:'synthetic-key-for-hashing-phone-numbers-only'};
const payload=JSON.stringify({user:{id:'11111111-1111-4111-8111-111111111111',phone:'919876543210'},sms:{otp:'012345'}});
function request(raw=payload,options={}){
 const id=options.id??'synthetic-event'; const timestamp=String(options.timestamp??Math.floor(Date.now()/1000));
 const signature=createHmac('sha256',secret).update(`${id}.${timestamp}.${raw}`).digest('base64');
 return new Request('https://staging.invalid/hook',{method:options.method??'POST',
   headers:{'webhook-id':id,'webhook-timestamp':timestamp,'webhook-signature':options.signature??'v1,'+signature},
   body:options.method==='GET'?undefined:raw});
}
function fixture(fetcher=async()=>Response.json({type:'success',request_id:'synthetic-request'})){
 const records=new Map();let sends=0;
 const store={
  async claim(id,digest,phoneHash){
    const old=records.get(id);if(old)return old.digest===digest&&old.status==='sent'?'sent':'blocked';
    records.set(id,{digest,phoneHash,status:'sending'});return 'send';
  },
  async finish(id,status){records.get(id).status=status;},
 };
 const handler=createSendSmsHandler(config,store,async(...args)=>{sends++;return fetcher(...args);});
 return {handler,records,sends:()=>sends};
}
test('signed hook delivers the supplied Supabase OTP server-side and never stores it',async()=>{
 const f=fixture(async(url,options)=>{
   assert.equal(new URL(url).searchParams.get('otp'),'012345');
   assert.equal(new URL(url).searchParams.get('mobile'),'919876543210');
   assert.equal(options.headers.authkey,config.authKey);
   return Response.json({type:'success',request_id:'synthetic-request'});
 });
 assert.equal((await f.handler(request())).status,200);
 assert.equal(f.sends(),1);
 const record=f.records.get('synthetic-event');assert.equal(record.status,'sent');
 assert.ok(!JSON.stringify(record).includes('012345'));assert.ok(!JSON.stringify(record).includes('919876543210'));
});
test('missing/invalid signature and expired hook cannot invoke the provider',async()=>{
 const f=fixture();
 assert.equal((await f.handler(request(payload,{signature:'v1,invalid'}))).status,401);
 assert.equal((await f.handler(request(payload,{timestamp:Math.floor(Date.now()/1000)-600}))).status,401);
 assert.equal(f.sends(),0);
});
test('a repeated sent event is acknowledged without a second SMS; changed payload is blocked',async()=>{
 const f=fixture();
 assert.equal((await f.handler(request())).status,200);
 assert.equal((await f.handler(request())).status,200);assert.equal(f.sends(),1);
 assert.equal((await f.handler(request(payload.replace('012345','654321')))).status,429);assert.equal(f.sends(),1);
});
test('ambiguous provider failure cannot trigger blind replay sends or leak provider errors',async()=>{
 const f=fixture(async()=>{throw new Error('synthetic-provider-sensitive-error');});
 const response=await f.handler(request());assert.equal(response.status,502);
 assert.ok(!(await response.text()).includes('synthetic-provider-sensitive-error'));
 assert.equal((await f.handler(request())).status,429);assert.equal(f.sends(),1);
 assert.equal(f.records.get('synthetic-event').status,'uncertain');
});
test('invalid phone, malformed OTP and oversized input are rejected before SMS dispatch',async()=>{
 const f=fixture();
 assert.equal((await f.handler(request(JSON.stringify({user:{phone:'123'},sms:{otp:'012345'}})))).status,400);
 assert.equal((await f.handler(request(JSON.stringify({user:{phone:'919876543210'},sms:{otp:'bad'}})))).status,400);
 assert.equal((await f.handler(request('x'.repeat(21_000)))).status,413);assert.equal(f.sends(),0);
});
test('missing hook configuration fails closed and responses never expose credentials',async()=>{
 const handler=createSendSmsHandler({...config,templateId:''},{claim:async()=>assert.fail('must not claim'),finish:async()=>{}},async()=>assert.fail('must not send'));
 const response=await handler(request());assert.equal(response.status,503);
 const text=await response.text();assert.ok(!text.includes(config.authKey));assert.ok(!text.includes(config.hookSecret));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createWidgetAuthHandler, AuthFailure, digestPhone } from '../supabase/functions/desii-widget-auth/handler.ts';
import { issueWidgetSession, BRIDGE_PROVIDER } from '../supabase/functions/desii-widget-auth/session.ts';
import { createWidgetOtpTransport } from '../src/services/widgetOtpTransport.ts';
const phone='+919876543210',challengeId='11111111-1111-4111-8111-111111111111';
const config={authKey:'unit-only-key',widgetId:'unit-only-widget',digestKey:'d'.repeat(64),smsEnabled:true,
  testPhoneDigest:await digestPhone('d'.repeat(64),phone)};
function harness(overrides={}){
  const calls=[];let result={status:'success',requestId:'unit-request'};
  const store={async reserve(phase,digest,body){calls.push({phase,digest,body});return{challengeId,lease:'unit-lease',allowSignup:false,widgetRequestId:'server-owned-request'};},
    async complete(...args){calls.push({completed:args});return true;}};
  const provider=async(...args)=>{calls.push({provider:args});return result;};
  const issue=async(...args)=>{calls.push({issue:args});return {access_token:'unit-access',refresh_token:'unit-refresh'};};
  const handler=createWidgetAuthHandler({...config,...overrides},store,issue,provider,overrides.loginAccountExists??(async()=>false));
  return {calls,store,setResult:r=>result=r,handler,
    request:(body,origin)=>handler(new Request('https://unit.invalid',{method:'POST',headers:{'Content-Type':'application/json',...(origin?{origin}:{})},body:JSON.stringify(body)}))};
}
test('SMS gate prevents provider calls and ledger writes until separate approval',async()=>{
  const h=harness({smsEnabled:false});const r=await h.request({phase:'send',phoneNumber:phone,allowSignup:true});
  assert.equal(r.status,503);assert.equal(h.calls.length,0);
});
test('staging SMS authorization fails closed for missing or different test-number digest',async()=>{
  for(const testPhoneDigest of [undefined,'0'.repeat(64)]){
    const h=harness({testPhoneDigest});const r=await h.request({phase:'send',phoneNumber:phone,allowSignup:true});
    assert.equal(r.status,403);assert.equal(h.calls.length,0);
  }
});
test('login for an unknown account is rejected before reserving budget or sending SMS',async()=>{
  const h=harness({loginAccountExists:async()=>false});
  const r=await h.request({phase:'send',phoneNumber:phone,allowSignup:false});
  assert.equal(r.status,403);assert.match((await r.json()).message,/Create an account/);
  assert.equal(h.calls.length,0);
});
test('validation and origin restrictions precede provider access',async()=>{
  const h=harness({webOrigin:'http://localhost:8081'});
  for(const body of [null,[],{phase:'send',phoneNumber:'123'},{phase:'verify',phoneNumber:phone,challengeId,code:'abc'}])
    assert.equal((await h.request(body)).status,400);
  assert.equal((await h.request({phase:'send',phoneNumber:phone,allowSignup:true},'https://wrong.invalid')).status,403);
  assert.equal(h.calls.length,0);
});
test('challenge binds phone and server-held provider request; consumption precedes session issuance',async()=>{
  const h=harness();
  const r=await h.request({phase:'verify',phoneNumber:phone,challengeId,code:'012345',allowSignup:true,role:'owner',reqId:'attacker-request'});
  assert.equal(r.status,200);
  assert.equal(h.calls[1].provider[3],'server-owned-request');
  assert.deepEqual(h.calls[3].issue,[phone,false]);
  assert.equal(h.calls[0].digest.length,64);assert.ok(!h.calls[0].digest.includes(phone));
  assert.equal(h.calls[2].completed[3],'success');
  assert.deepEqual(await r.json(),{session:{access_token:'unit-access',refresh_token:'unit-refresh'}});
  assert.equal(r.headers.get('cache-control'),'no-store');
});
test('wrong, expired and replayed codes cannot issue a session',async()=>{
  for(const status of ['invalid','expired']){
    const h=harness();h.setResult({status});
    assert.equal((await h.request({phase:'verify',phoneNumber:phone,challengeId,code:'012345'})).status,status==='invalid'?400:410);
    assert.ok(!h.calls.some(c=>c.issue));
  }
  const h=harness();h.store.complete=async()=>false;
  assert.equal((await h.request({phase:'verify',phoneNumber:phone,challengeId,code:'012345'})).status,410);
  assert.ok(!h.calls.some(c=>c.issue));
});
test('provider failure expires challenge and never returns provider secrets',async()=>{
  const events=[];const handler=createWidgetAuthHandler(config,{reserve:async()=>({challengeId,lease:'lease',allowSignup:false}),
    complete:async(...args)=>{events.push(args);return true;}},async()=>assert.fail('no session'),async()=>{throw Error('private-provider-error');});
  const r=await handler(new Request('https://unit.invalid',{method:'POST',body:JSON.stringify({phase:'send',phoneNumber:phone,allowSignup:true})}));
  assert.equal(r.status,502);assert.equal(events[0][3],'expired');assert.ok(!(await r.text()).includes('private-provider-error'));
});
test('bridge uses supported Auth primitives, stable secret credential, and never changes existing account permissions',async()=>{
  let user=null,created=0;const passwords=[];
  const backend={find:async()=>user,
    create:async(id,value,password)=>{created++;passwords.push(password);return user={id,phone:value.slice(1),phone_confirmed_at:new Date().toISOString(),app_metadata:{desii_auth_bridge:BRIDGE_PROVIDER,permission:'unchanged'}};},
    signIn:async(value,password)=>{assert.equal(value,phone);passwords.push(password);return{access_token:'unit-access',refresh_token:'unit-refresh'};}};
  await assert.rejects(issueWidgetSession(phone,false,'s'.repeat(64),backend),e=>e instanceof AuthFailure&&e.status===403);
  await issueWidgetSession(phone,true,'s'.repeat(64),backend);
  await issueWidgetSession(phone,false,'s'.repeat(64),backend);
  assert.equal(created,1);assert.equal(new Set(passwords).size,1);assert.equal(passwords[0].length,68);
  assert.equal(user.app_metadata.permission,'unchanged');
});
test('legacy, banned, unconfirmed, wrong-phone and MFA accounts cannot use the bridge',async()=>{
  const base={id:challengeId,phone:phone.slice(1),phone_confirmed_at:new Date().toISOString(),app_metadata:{desii_auth_bridge:BRIDGE_PROVIDER}};
  for(const change of [{app_metadata:{}},{banned_until:'2099-01-01T00:00:00Z'},{phone_confirmed_at:null},{phone:'919999999999'},{factors:[{status:'verified'}]}]){
    await assert.rejects(issueWidgetSession(phone,true,'s'.repeat(64),{find:async()=>({...base,...change}),
      create:async()=>assert.fail('must not duplicate'),signIn:async()=>assert.fail('must not sign in')}),e=>e.status===403);
  }
});
test('frontend sends no client roles, exposes no password and defers session installation to the auth adapter',async()=>{
  const calls=[];const client={functions:{invoke:async(name,{body})=>{calls.push({name,body});return {data:body.phase==='verify'?{session:{access_token:'unit-access',refresh_token:'unit-refresh'}}:{challengeId},error:null};}}};
  const pending=await createWidgetOtpTransport(client).request(phone,true);
  await pending.resend();assert.deepEqual(await pending.confirm('012345'),{access_token:'unit-access',refresh_token:'unit-refresh'});
  assert.deepEqual(calls.map(c=>c.body.phase),['send','resend','verify']);
  assert.ok(calls.every(c=>c.name==='desii-widget-auth'&&!('role'in c.body)&&!('password'in c.body)));
});

test('frontend explains unknown accounts but never reflects private provider errors',async()=>{
  const requestWith = (status,message) => createWidgetOtpTransport({functions:{invoke:async()=>({
    data:null,error:{context:new Response(JSON.stringify({message}),{status})},
  })}}).request(phone,false);
  await assert.rejects(requestWith(403,'No account was found. Choose Create an account first.'),
    /Choose Create an account first/);
  await assert.rejects(requestWith(403,'private-provider-diagnostic'),
    error=>error.message==='Sign-in is temporarily unavailable. Please try again later.');
  await assert.rejects(requestWith(502,'private-provider-diagnostic'),
    error=>error.message.includes('resend wait')&&!error.message.includes('private-provider'));
  await assert.rejects(requestWith(410,'private-provider-diagnostic'),/session expired/);
  await assert.rejects(requestWith(429,'private-provider-diagnostic'),/Please wait/);
});

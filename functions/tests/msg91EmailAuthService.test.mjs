import test from 'node:test';
import assert from 'node:assert/strict';
import {Timestamp} from 'firebase-admin/firestore';
import {createCustomerEmailOtpHandlers,createMsg91EmailWidget} from '../src/msg91EmailAuthService.ts';

const secrets={authKey:'server-auth-key',widgetId:'email-widget-id',tokenAuth:'server-widget-token',digestKey:'x'.repeat(40)};
function harness({verify='success',users=new Map(),provider}={}){
  const docs=new Map(),sent=[],resendCalls=[],verifyCalls=[],tokens=[],created=[],prepared=[];let clock=1_800_000_000_000,next=0;
  const ref=path=>({path,id:path.split('/').at(-1),async get(){const value=docs.get(path);return {exists:value!==undefined,data:()=>value};},async update(p){docs.set(path,{...docs.get(path),...p});}});
  const db={doc:ref,collection(name){return {doc(id){return ref(`${name}/${id??`challenge-${String(++next).padStart(20,'0')}`}`);},where(){return this;},limit(){return this;},async get(){return {docs:[]};}};},async runTransaction(work){const writes=[];const tx={async get(r){let v=docs.get(r.path);return {exists:v!==undefined,data:()=>v};},set(r,v){writes.push([r.path,{...docs.get(r.path),...v}]);},create(r,v){writes.push([r.path,v]);},update(r,v){writes.push([r.path,{...docs.get(r.path),...v}]);}};const value=await work(tx);for(const [p,v] of writes)docs.set(p,v);return value;}};
  const providerMock=provider??{async send(email,c){sent.push({email,c});return 'provider-request-id';},async resend(reqId,c){resendCalls.push({reqId,c});return 'provider-resend-id';},async verify(reqId,code,email,c){verifyCalls.push({reqId,code,email,c});return verify;}};
  const auth={async getUserByEmail(email){const u=users.get(email)??[...users.values()].find(x=>x.email===email);if(!u)throw Object.assign(new Error('not found'),{code:'auth/user-not-found'});return u;},async createUser(input){created.push(input);if([...users.values()].some(x=>x.email===input.email))throw Object.assign(new Error('exists'),{code:'auth/email-already-exists'});const u={uid:`new-${created.length}`,email:input.email,emailVerified:input.emailVerified,displayName:input.displayName??null,disabled:false};users.set(input.email,u);return u;},async updateUser(uid,updates){const u=[...users.values()].find(x=>x.uid===uid);if(updates.email&&[...users.values()].some(x=>x.uid!==uid&&x.email===updates.email))throw Object.assign(new Error('exists'),{code:'auth/email-already-exists'});Object.assign(u,updates);return u;},async getUser(uid){return [...users.values()].find(x=>x.uid===uid);},async createCustomToken(uid){tokens.push(uid);return `token-${uid}`;}};
  const handlers=createCustomerEmailOtpHandlers({db,auth,secrets:()=>secrets,provider:providerMock,now:()=>Timestamp.fromMillis(clock),prepareAccount:async uid=>prepared.push(uid)});
  const request=(data,uid)=>({data,auth:uid?{uid}:null,rawRequest:{ip:'192.0.2.8'}});
  return {handlers,request,docs,sent,resendCalls,verifyCalls,tokens,created,prepared,users,setTime(ms){clock=ms;},get time(){return clock;}};
}

test('MSG91 Widget Email flow uses identifier email, reqId resend/verify and server-only access token check',async t=>{
  const calls=[],responses=[{type:'success',message:'req-one'},{type:'success',message:'req-two'},
    {type:'success',message:'jwt-private'},{type:'success',message:'user@example.com'}];
  t.mock.method(globalThis,'fetch',async(url,init)=>{calls.push({url:String(url),init,body:JSON.parse(init.body)});return Response.json(responses.shift());});
  const api=createMsg91EmailWidget();
  const reqId=await api.send('user@example.com',secrets);const newReq=await api.resend(reqId,secrets);
  const valid=await api.verify(newReq,'001234','user@example.com',secrets);
  assert.equal(valid,'success');assert.equal(calls[0].url,'https://api.msg91.com/api/v5/widget/sendOtp');
  assert.deepEqual(calls[0].body,{widgetId:secrets.widgetId,tokenAuth:secrets.tokenAuth,identifier:'user@example.com'});
  assert.deepEqual(calls[1].body,{widgetId:secrets.widgetId,tokenAuth:secrets.tokenAuth,reqId:'req-one'});
  assert.deepEqual(calls[2].body,{widgetId:secrets.widgetId,tokenAuth:secrets.tokenAuth,reqId:'req-two',otp:'001234'});
  assert.deepEqual(calls[3].body,{'access-token':'jwt-private'});assert.equal(calls[3].init.headers.authkey,secrets.authKey);
  assert.ok(calls.slice(0,3).every(x=>x.init.headers.authkey===undefined));
  assert.ok(calls.every(x=>!x.url.includes(secrets.authKey)&&!x.url.includes(secrets.tokenAuth)));
});

test('new email customer can register only after verified Widget code and receives Firebase custom token',async()=>{
  const h=harness();const sent=await h.handlers.send(h.request({email:' User@Example.COM ',allowSignup:true,audience:'customer',displayName:'Punit'}));
  assert.deepEqual(Object.keys(sent).sort(),['challengeId','expiresInSeconds','resendAfterSeconds']);assert.equal(h.sent[0].email,'user@example.com');
  const challenge=h.docs.get(`customerEmailOtpChallenges/${sent.challengeId}`);assert.equal(challenge.email,'user@example.com');assert.equal('otp'in challenge,false);
  const result=await h.handlers.verify(h.request({challengeId:sent.challengeId,code:'001234'}));
  assert.deepEqual(result,{customToken:'token-new-1'});assert.equal(h.created[0].emailVerified,true);assert.deepEqual(h.prepared,['new-1']);
  assert.deepEqual(h.verifyCalls[0],{reqId:'provider-request-id',code:'001234',email:'user@example.com',c:secrets});
});

test('existing verified email user signs in without creating a duplicate account',async()=>{
  const user={uid:'existing-email-uid',email:'known@example.com',emailVerified:true,disabled:false};
  const h=harness({users:new Map([[user.email,user]])});const sent=await h.handlers.send(h.request({email:user.email,allowSignup:false,audience:'customer'}));
  const result=await h.handlers.verify(h.request({challengeId:sent.challengeId,code:'123456'}));
  assert.deepEqual(result,{customToken:'token-existing-email-uid'});assert.equal(h.created.length,0);assert.equal(h.tokens[0],user.uid);
});

test('verified email links to the already signed-in Firebase UID and never creates a second account',async()=>{
  const existing={uid:'legacy-phone-uid',email:null,emailVerified:false,phoneNumber:'+919876543210',disabled:false};
  const h=harness({users:new Map([['legacy-phone-uid',existing]])});
  const sent=await h.handlers.linkSend(h.request({email:'linked@example.com'},existing.uid));
  const result=await h.handlers.linkVerify(h.request({challengeId:sent.challengeId,code:'123456'},existing.uid));
  assert.deepEqual(result,{linked:true,email:'linked@example.com'});assert.equal(existing.email,'linked@example.com');assert.equal(existing.emailVerified,true);
  assert.equal(h.created.length,0);assert.equal(h.tokens.length,0);
});

test('email linking cannot be completed under another account session',async()=>{
  const h=harness();const sent=await h.handlers.linkSend(h.request({email:'one@example.com'},'account-one'));
  await assert.rejects(h.handlers.linkVerify(h.request({challengeId:sent.challengeId,code:'123456'},'account-two')),e=>e.code==='unauthenticated');
  assert.equal(h.tokens.length,0);
});

test('linking an email already owned by another Firebase user fails without changing identities',async()=>{
  const owner={uid:'email-owner',email:'taken@example.com',emailVerified:true,disabled:false};
  const legacy={uid:'legacy-phone-uid',email:null,emailVerified:false,phoneNumber:'+919876543210',disabled:false};
  const h=harness({users:new Map([[owner.email,owner],[legacy.uid,legacy]])});const sent=await h.handlers.linkSend(h.request({email:owner.email},legacy.uid));
  await assert.rejects(h.handlers.linkVerify(h.request({challengeId:sent.challengeId,code:'123456'},legacy.uid)),e=>e.code==='already-exists');
  assert.equal(legacy.email,null);assert.equal(h.created.length,0);assert.equal(h.tokens.length,0);
});

test('staff email sign-in requires active shop membership',async()=>{
  const staff={uid:'staff-user',email:'staff@example.com',emailVerified:true,disabled:false};
  const h=harness({users:new Map([[staff.email,staff]])});const sent=await h.handlers.send(h.request({email:'staff@example.com',allowSignup:false,audience:'staff'}));
  await assert.rejects(h.handlers.verify(h.request({challengeId:sent.challengeId,code:'123456'})),e=>e.code==='permission-denied');
  assert.equal(h.tokens.length,0);
});

test('staff email sign-in uses the same nested membership document as staff authorization',async()=>{
  const time=Timestamp.fromMillis(1_800_000_000_000);
  const owner={uid:'shop-owner',email:'owner@example.com',emailVerified:true,disabled:false};
  const h=harness({users:new Map([[owner.email,owner]])});
  h.docs.set(`shops/desi-bites-cafe/members/${owner.uid}`,{role:'owner',active:true,grantedBy:owner.uid,grantedAt:time});
  const sent=await h.handlers.send(h.request({email:owner.email,allowSignup:false,audience:'staff'}));
  const result=await h.handlers.verify(h.request({challengeId:sent.challengeId,code:'123456'}));
  assert.deepEqual(result,{customToken:'token-shop-owner'});
});

test('wrong email OTP is rejected and verification attempts are counted',async()=>{
  const h=harness({verify:'invalid'});const sent=await h.handlers.send(h.request({email:'valid@example.com',allowSignup:true,audience:'customer'}));
  await assert.rejects(h.handlers.verify(h.request({challengeId:sent.challengeId,code:'111111'})),e=>e.code==='invalid-argument');
  assert.equal(h.verifyCalls.length,1);assert.equal(h.docs.get(`customerEmailOtpChallenges/${sent.challengeId}`).attempts,1);assert.equal(h.tokens.length,0);
});

test('expired email challenge cannot be verified or create a Firebase session',async()=>{
  const h=harness();const sent=await h.handlers.send(h.request({email:'valid@example.com',allowSignup:true,audience:'customer'}));
  h.setTime(h.time+15*60_000);
  await assert.rejects(h.handlers.verify(h.request({challengeId:sent.challengeId,code:'111111'})),e=>e.code==='deadline-exceeded');
  assert.equal(h.verifyCalls.length,0);assert.equal(h.tokens.length,0);
});

test('email resend observes cooldown and issues a replacement request id',async()=>{
  const h=harness();const sent=await h.handlers.send(h.request({email:'valid@example.com',allowSignup:true,audience:'customer'}));
  await assert.rejects(h.handlers.resend(h.request({challengeId:sent.challengeId})),e=>e.code==='resource-exhausted');
  h.setTime(h.time+60_000);
  const result=await h.handlers.resend(h.request({challengeId:sent.challengeId}));
  assert.deepEqual(result,{resent:true,resendAfterSeconds:60});assert.equal(h.resendCalls.length,1);
});

test('failed email delivery and missing secrets fail closed without OTP or credential disclosure',async()=>{
  const h=harness({provider:{async send(){throw new Error('private provider detail');}}});
  await assert.rejects(h.handlers.send(h.request({email:'valid@example.com',allowSignup:true,audience:'customer'})),e=>e.code==='unavailable'&&!e.message.includes('private'));
  const noConfig=harness({});
  const bad=createCustomerEmailOtpHandlers({db:{doc(){},collection(){},runTransaction(){}},auth:{},secrets:()=>({...secrets,tokenAuth:''})});
  await assert.rejects(bad.send(noConfig.request({email:'valid@example.com',allowSignup:true,audience:'customer'})),e=>e.code==='failed-precondition');
});

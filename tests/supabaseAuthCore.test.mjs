import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseAuthAdapter } from '../src/services/supabaseAuthCore.ts';
const session = { user:{id:'11111111-1111-4111-8111-111111111111',email:'punit@example.com',email_confirmed_at:'2026-12-05T00:00:00Z'},access_token:'synthetic-session',refresh_token:'synthetic-refresh' };
const flush=async()=>{for(let i=0;i<5;i++) await new Promise(resolve=>setImmediate(resolve));};
function harness() {
  let callback, active=null, verificationError=null, requestError=null, mapping;
  const calls=[];
  const client={
    auth:{
      getSession:async()=>({data:{session:active},error:null}),
      onAuthStateChange:fn=>{callback=fn;return {data:{subscription:{unsubscribe(){calls.push('unsubscribe');}}}};},
      signInWithOtp:async input=>{calls.push(input);return {error:requestError};},
      verifyOtp:async input=>{calls.push(input);active=verificationError?null:session;return {data:{session:active},error:verificationError};},
      signOut:async()=>{active=null;callback?.('SIGNED_OUT',null);return {error:null};},
      stopAutoRefresh:()=>calls.push('stop-refresh'),
      startAutoRefresh:()=>calls.push('start-refresh'),
    },
    from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{display_name:'Fixture'},error:null})})})}),
    rpc:async name=>mapping?mapping(name):({data:{accountUid:'existing-account',email:'punit@example.com',phoneNumber:'+919876543210',displayName:'Fixture'},error:null}),
  };
  const adapter=createSupabaseAuthAdapter(client,async()=>calls.push('clear-storage'));
  const values=[],errors=[];adapter.observeAuth(user=>values.push(user),error=>errors.push(error));
  return {adapter,calls,values,errors,client,
    failVerify:()=>{verificationError={code:'otp_expired'};},
    failRequest:error=>{requestError=error;},
    map:fn=>{mapping=fn;},
    emit:(event,value)=>{active=value;callback(event,value);},
  };
}
test('email signup failures preserve safe Supabase error codes for actionable UI messages',async()=>{
  const h=harness();await flush();h.failRequest({code:'email_address_not_authorized',message:'sensitive provider detail'});
  await assert.rejects(h.adapter.requestOtp('new@example.com',{allowSignup:true,displayName:'New Customer'}),error=>{
    assert.equal(error.code,'email_address_not_authorized');
    assert.doesNotMatch(error.message,/sensitive provider detail/);
    return true;
  });
});
test('email resend failures preserve provider error codes',async()=>{
  const h=harness();await flush();
  const pending=await h.adapter.requestOtp('punit@example.com',{allowSignup:false,displayName:''});
  h.failRequest({code:'over_email_send_rate_limit',message:'provider detail'});
  await assert.rejects(pending.resend(),error=>error.code==='over_email_send_rate_limit');
});
test('email is normalized and signup permission is explicit; resend uses Supabase Auth',async()=>{
  const h=harness();await flush();
  const pending=await h.adapter.requestOtp(' PUNIT@Example.com ',{allowSignup:false,displayName:''});
  await pending.resend();
  const requests=h.calls.filter(x=>typeof x==='object'&&x.email);
  assert.equal(requests.length,2);
  assert.equal(requests[0].email,'punit@example.com');
  assert.equal(requests[0].options.shouldCreateUser,false);
  assert.equal(requests[1].options.shouldCreateUser,false);
});
test('verified email OTP establishes the Supabase session before resolving app identity',async()=>{
  const h=harness();await flush();const pending=await h.adapter.requestOtp('punit@example.com',{allowSignup:true,displayName:''});
  await pending.confirm('012345');
  assert.ok(h.calls.some(c=>c.type==='email'&&c.token==='012345'));
  assert.equal(h.adapter.currentUser().uid,'existing-account');
  assert.equal(h.adapter.currentUser().authUserId,session.user.id);
  assert.equal(h.adapter.currentUser().email,'punit@example.com');
  assert.equal(h.adapter.currentUser().phoneNumber,'+919876543210');
  assert.equal(await h.adapter.accessToken('existing-account'),'synthetic-session');
});
test('invalid/expired OTP and malformed codes cannot grant an application identity',async()=>{
  const h=harness();await flush();h.failVerify();
  const pending=await h.adapter.requestOtp('punit@example.com',{allowSignup:false,displayName:''});
  await assert.rejects(pending.confirm('012345'),/invalid or expired/);
  await assert.rejects(pending.confirm('x'),/six-digit/);
  assert.equal(h.adapter.currentUser(),null);
});
test('mapping failures are surfaced instead of substituting the Auth UUID or a fake role',async()=>{
  const h=harness();await flush();h.map(async()=>({data:null,error:{code:'42501'}}));
  const pending=await h.adapter.requestOtp('punit@example.com',{allowSignup:true,displayName:''});
  await assert.rejects(pending.confirm('012345'),/could not be connected/);
  assert.equal(h.adapter.currentUser(),null);
});
test('late identity results cannot restore a signed-out session',async()=>{
  const h=harness();await flush();let resolve;
  h.map(()=>new Promise(r=>{resolve=r;}));h.emit('SIGNED_IN',session);await flush();
  await h.adapter.logout();resolve({data:{accountUid:'old-account',email:'punit@example.com'},error:null});await flush();
  assert.equal(h.adapter.currentUser(),null);
  assert.ok(h.calls.includes('clear-storage'));
  h.emit('TOKEN_REFRESHED',session);await flush();
  assert.equal(h.adapter.currentUser(),null);
  await assert.rejects(h.adapter.accessToken('old-account'),/Sign in again/);
});
test('same-user token refresh preserves the mapped identity',async()=>{
  const h=harness();await flush();h.emit('SIGNED_IN',session);await flush();
  h.emit('TOKEN_REFRESHED',{...session,access_token:'synthetic-renewed'});await flush();
  assert.equal(h.adapter.currentUser().uid,'existing-account');
  assert.equal(await h.adapter.accessToken('existing-account'),'synthetic-renewed');
});
test('stored session restoration resolves the mapped identity',async()=>{
  const h=harness();h.emit('INITIAL_SESSION',session);await flush();
  assert.equal(h.adapter.currentUser().uid,'existing-account');
});
test('sign-out clears stored credentials even when remote sign-out fails',async()=>{
  const h=harness();await flush();h.emit('SIGNED_IN',session);await flush();
  h.client.auth.signOut=async()=>{throw new Error('offline');};
  await assert.rejects(h.adapter.logout(),/offline/);
  assert.equal(h.adapter.currentUser(),null);assert.ok(h.calls.includes('clear-storage'));
});
test('profile name updates use the mapped UID and preserve the default address',async()=>{
  const h=harness();await flush();h.emit('SIGNED_IN',session);await flush();
  h.client.from=()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{default_address_id:'home'},error:null})})})});
  let input;h.client.rpc=async(name,body)=>{assert.equal(name,'desii_save_profile');input=body;return {error:null};};
  await h.adapter.saveDisplayName('Updated');
  assert.equal(input.new_default_address_id,'home');assert.equal(h.adapter.currentUser().displayName,'Updated');
});

// Provider contract fixtures only. No network requests or real OTPs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { msg91Widget, WidgetProviderFailure } from '../supabase/functions/_shared/msg91-widget.ts';

const config={authKey:'contract-fixture-auth-key',widgetId:'contract-fixture-widget'};
const phone='+919876543210';
function provider(t,replies){
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push({url,options,body:JSON.parse(options.body)});
    const reply=replies.shift();
    if(reply instanceof Error)throw reply;
    assert.ok(reply,'Unexpected provider call');
    return Response.json(reply.body,{status:reply.status??200});
  });
  return calls;
}
test('staging Widget send uses server auth header and no custom SMS/DLT fields',async t=>{
  const calls=provider(t,[{body:{type:'success',message:'request_one'}}]);
  assert.deepEqual(await msg91Widget(config,'send',phone),{status:'success',requestId:'request_one'});
  assert.equal(calls[0].url,'https://api.msg91.com/api/v5/widget/sendOtp');
  assert.deepEqual(calls[0].body,{widgetId:config.widgetId,identifier:'919876543210'});
  assert.equal(calls[0].options.headers.authkey,config.authKey);
  assert.equal(calls[0].options.redirect,'error');
  assert.ok(calls[0].options.signal instanceof AbortSignal);
  assert.ok(!calls[0].url.includes(config.authKey));
});
test('Widget token authentication stays server-side for send/retry/verify while access-token check uses Auth Key',async t=>{
  const tokenConfig={...config,tokenAuth:'server-only-widget-token'};
  const calls=provider(t,[{body:{type:'success',message:'request_token'}},
    {body:{type:'success',message:'request_retry'}},
    {body:{type:'success',message:'fixture-provider-token'}},
    {body:{type:'success',message:'919876543210'}}]);
  await msg91Widget(tokenConfig,'send',phone);
  await msg91Widget(tokenConfig,'resend',phone,'request_token');
  await msg91Widget(tokenConfig,'verify',phone,'request_retry','000000');
  for(const call of calls.slice(0,3)){
    assert.equal(call.body.tokenAuth,tokenConfig.tokenAuth);
    assert.equal(call.options.headers.authkey,undefined);
    assert.ok(!JSON.stringify(call).includes(config.authKey));
  }
  assert.deepEqual(calls[3].body,{'access-token':'fixture-provider-token'});
  assert.equal(calls[3].options.headers.authkey,config.authKey);
});
test('Widget retry binds to provider request ID and does not switch to SendOTP',async t=>{
  const calls=provider(t,[{body:{type:'success',message:'request_two'}}]);
  assert.deepEqual(await msg91Widget(config,'resend',phone,'request_one'),{status:'success',requestId:'request_two'});
  assert.equal(calls[0].url,'https://api.msg91.com/api/v5/widget/retryOtp');
  assert.deepEqual(calls[0].body,{widgetId:config.widgetId,reqId:'request_one'});
});
test('verified OTP requires a second server-side access-token check matching the phone',async t=>{
  const calls=provider(t,[{body:{type:'success',message:'fixture-provider-token'}},
    {body:{type:'success',message:'919876543210'}}]);
  assert.deepEqual(await msg91Widget(config,'verify',phone,'request_one','000000'),{status:'success'});
  assert.deepEqual(calls[0].body,{widgetId:config.widgetId,reqId:'request_one',otp:'000000'});
  assert.equal(calls[1].url,'https://api.msg91.com/api/v5/widget/verifyAccessToken');
  assert.deepEqual(calls[1].body,{'access-token':'fixture-provider-token'});
  assert.equal(calls[1].options.headers.authkey,config.authKey);
});
test('provider verification for another phone cannot grant authentication',async t=>{
  provider(t,[{body:{type:'success',message:'fixture-provider-token'}},{body:{type:'success',message:'919999999999'}}]);
  await assert.rejects(msg91Widget(config,'verify',phone,'request_one','000000'),/could not confirm/);
});
test('invalid and expired OTP responses never progress to access-token validation',async t=>{
  const calls=provider(t,[{status:400,body:{type:'error',message:'Invalid OTP'}},
    {status:400,body:{type:'error',message:'OTP expired'}}]);
  assert.deepEqual(await msg91Widget(config,'verify',phone,'request_one','000000'),{status:'invalid'});
  assert.deepEqual(await msg91Widget(config,'verify',phone,'request_one','000000'),{status:'expired'});
  assert.equal(calls.length,2);
});
test('missing request ID is rejected without contacting provider',async t=>{
  const calls=provider(t,[]);
  assert.deepEqual(await msg91Widget(config,'resend',phone),{status:'expired'});
  assert.deepEqual(await msg91Widget(config,'verify',phone),{status:'expired'});
  assert.equal(calls.length,0);
});
test('provider rate limit and timeout fail without automatic retries or private errors',async t=>{
  const calls=provider(t,[{status:429,body:{type:'error',message:'private-provider-detail'}},new Error('private-timeout-detail')]);
  await assert.rejects(msg91Widget(config,'send',phone),e=>e.message==='MSG91 Widget request failed.');
  await assert.rejects(msg91Widget(config,'send',phone),e=>e instanceof WidgetProviderFailure
    && e.reason==='provider_network_failure' && !e.message.includes('private-timeout'));
  // Handler tests separately verify these internal errors are suppressed at the public boundary.
  assert.equal(calls.length,2);
});
test('malformed success response cannot be treated as an accepted Widget request',async t=>{
  provider(t,[{body:{type:'success',message:'invalid request id with spaces'}}]);
  await assert.rejects(msg91Widget(config,'send',phone),e=>e.reason==='provider_invalid_request_id');
});

test('safe diagnostics classify failures without retaining provider message contents',async t=>{
  provider(t,[{status:403,body:{type:'error',message:'invalid authkey private-detail'}},
    {status:400,body:{type:'error',message:'Captcha is enabled private-detail'}},
    {status:400,body:{type:'error',message:'Insufficient credit private-detail'}}]);
  for(const reason of ['provider_authorization','unsupported_widget_setting','provider_allowance']){
    await assert.rejects(msg91Widget(config,'send',phone),e=>e.reason===reason&&!JSON.stringify(e).includes('private-detail'));
  }
});
test('diagnostic vocabulary discards phones, keys and unknown provider text',async t=>{
  provider(t,[{body:{type:'error',message:'Widget disabled for account 919876543210 abcSUPERSECRETxyz'}}]);
  await assert.rejects(msg91Widget(config,'send',phone),e=>{
    assert.equal(e.reason,'provider_widget_configuration');
    assert.deepEqual(e.hints,['widget','disabled','account']);
    assert.equal(e.messageKind,'string');
    assert.ok(!JSON.stringify(e).includes('919876543210'));
    assert.ok(!JSON.stringify(e).includes('SUPERSECRET'));
    return true;
  });
});

import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {PGlite} from '@electric-sql/pglite';
import {createWidgetStore} from '../supabase/functions/desii-widget-auth/store.ts';
// Execute the actual tagged SQL against PostgreSQL, with test-only fixtures.
function tagged(db){
  const sql=async(strings,...values)=>{
    let text=strings[0];for(let i=0;i<values.length;i++)text+='$'+(i+1)+strings[i+1];
    return (await db.query(text,values)).rows;
  };
  sql.begin=fn=>db.transaction(tx=>fn(tagged(tx)));return sql;
}
test('Widget challenge SQL enforces cooldowns, limits, server binding, leases and single consumption',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  await db.exec('create schema desii_private;create role anon;create role authenticated;');
  for(const name of ['20261201000500_desii_spark_auth.sql','20261202000100_desii_msg91_widget.sql','20261202000200_desii_msg91_widget_request_validation.sql'])
    await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
  await db.exec(readFileSync(new URL('../supabase/staging/increase_widget_send_allowance.sql',import.meta.url),'utf8'));
  const store=createWidgetStore(tagged(db));const digest='a'.repeat(64);
  const sent=await store.reserve('send',digest,{allowSignup:false,role:'owner'});
  assert.equal(sent.allowSignup,false);
  await assert.rejects(store.reserve('send',digest,{allowSignup:true}),e=>e.status===429);
  assert.equal(await store.complete('send',digest,sent.lease,'success','request-one'),true);
  await assert.rejects(store.reserve('resend',digest,{challengeId:sent.challengeId}),e=>e.status===429);
  await assert.rejects(store.reserve('verify',digest,{challengeId:crypto.randomUUID()}),e=>e.status===410);
  await db.exec("update desii_private.auth_otp_challenges set next_send_at=now()-interval '1 second'");
  const resend=await store.reserve('resend',digest,{challengeId:sent.challengeId});
  assert.equal(resend.widgetRequestId,'request-one');assert.equal(resend.allowSignup,false);
  await store.complete('resend',digest,resend.lease,'success','request-two');
  for(let i=0;i<5;i++){
    const verify=await store.reserve('verify',digest,{challengeId:sent.challengeId,allowSignup:true});
    assert.equal(verify.widgetRequestId,'request-two');assert.equal(verify.allowSignup,false);
    await assert.rejects(store.reserve('verify',digest,{challengeId:sent.challengeId}),e=>e.status===429);
    await store.complete('verify',digest,verify.lease,'invalid');
  }
  await assert.rejects(store.reserve('verify',digest,{challengeId:sent.challengeId}),e=>e.status===429);
  const other='b'.repeat(64);const otherSent=await store.reserve('send',other,{allowSignup:true});
  await store.complete('send',other,otherSent.lease,'success','other-request');
  const verified=await store.reserve('verify',other,{challengeId:otherSent.challengeId});
  assert.equal(await store.complete('verify',other,verified.lease,'success'),true);
  assert.equal(await store.complete('verify',other,verified.lease,'success'),false);
  await assert.rejects(store.reserve('verify',other,{challengeId:otherSent.challengeId}),e=>e.status===410);
  await db.exec('update desii_private.auth_sms_budget set requests=60');
  await assert.rejects(store.reserve('send','c'.repeat(64),{allowSignup:true}),e=>e.status===429);
  assert.equal((await db.query('select count(*)::int as n from desii_private.auth_otp_challenges')).rows[0].n,2);
  // Staging allowance is larger without resetting the existing phone window.
  await db.exec("update desii_private.auth_sms_budget set requests=1; update desii_private.auth_otp_challenges set send_attempts=5,next_send_at=now()-interval '1 second',lease_until=now()-interval '1 second'");
  await assert.rejects(store.reserve('send',digest,{allowSignup:true}),e=>e.status===429);
  const stagingStore=createWidgetStore(tagged(db),10);
  for(let i=6;i<=10;i++) {
    const next=await stagingStore.reserve('send',digest,{allowSignup:true});
    await stagingStore.complete('send',digest,next.lease,'success','staging-request');
    await assert.rejects(stagingStore.reserve('send',digest,{allowSignup:true}),e=>e.status===429);
    await db.exec("update desii_private.auth_otp_challenges set next_send_at=now()-interval '1 second'");
  }
  await assert.rejects(stagingStore.reserve('send',digest,{allowSignup:true}),e=>e.status===429);
  assert.equal((await db.query('select send_attempts from desii_private.auth_otp_challenges where phone_digest=$1',[digest])).rows[0].send_attempts,10);
});

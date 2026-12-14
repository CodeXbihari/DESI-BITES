import test from 'node:test';import assert from 'node:assert/strict';
import {requireStagingAuthRuntime}from'../src/config/stagingNativeAuth.ts';
const native={version:1,ready:true,applicationId:'com.desi.app.stage1',projectId:'demo-desiibites-stage1',
  transport:'usb',host:'127.0.0.1',authPort:9099,firestorePort:8080,functionsPort:5001,authConnected:true,firestoreConnected:true};
const url='https://wfjsjsmbesykvvbcsqft.supabase.co',key='sb_publishable_unit';
test('only the separate verified Android package can select hosted staging',()=>{
  assert.doesNotThrow(()=>requireStagingAuthRuntime('android',native,false,url,key));
  for(const proof of [null,undefined,{...native,applicationId:'com.desi.app'},{...native,ready:false}])
    assert.throws(()=>requireStagingAuthRuntime('android',proof,false,url,key));
  assert.throws(()=>requireStagingAuthRuntime('android',native,true,url,key));
  assert.throws(()=>requireStagingAuthRuntime('android',native,false,'https://cxqulxxpaorglpwowaoq.supabase.co',key));
});

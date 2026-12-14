// No SMS is sent. The positive Auth test uses a temporary administrator-created
// fixture, not MSG91 verification. Never interpret it as an OTP delivery test.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {parseEnv} from 'node:util';
import {randomInt} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';
import {issueWidgetSession,BRIDGE_PROVIDER} from '../supabase/functions/desii-widget-auth/session.ts';
const ref='wfjsjsmbesykvvbcsqft',url=`https://${ref}.supabase.co`;
if(process.argv[2]!=='--run-staging-auth-primitive-test')throw Error('Explicit staging Auth fixture test flag required.');
const pub=parseEnv(readFileSync('.env.staging','utf8'));
assert.equal(pub.EXPO_PUBLIC_SUPABASE_URL,url);
const secrets=parseEnv(readFileSync('.env.staging.server','utf8'));
// This fixture test never invokes the Widget endpoint or MSG91. Its safety
// does not depend on a stale local copy of the hosted SMS gate.
assert.equal(pub.EXPO_PUBLIC_AUTH_MODE,'supabase');
const r=spawnSync('supabase',['projects','api-keys','--remote='+ref,'--reveal','--output','json'],{encoding:'utf8',maxBuffer:4*1024*1024});
if(r.status!==0)throw Error('Staging server credential lookup failed; raw response suppressed.');
const keys=JSON.parse(r.stdout);const key=keys.find(k=>k.name==='service_role')?.api_key;
if(!key||key.includes('*'))throw Error('Server-only test credential unavailable.');
const options={auth:{persistSession:false,autoRefreshToken:false}};
const admin=createClient(url,key,options),client=createClient(url,pub.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
let createdId;let creates=0;
const phone='+919'+String(randomInt(0,1_000_000_000)).padStart(9,'0');
const results={project:ref,realSmsSent:false,realOtpVerificationTested:false};
try{
  const backend={
    async find(){if(!createdId)return null;const {data,error}=await admin.auth.admin.getUserById(createdId);assert.equal(error,null,'Fixture lookup');return data.user;},
    async create(id,value,password){const{data,error}=await admin.auth.admin.createUser({id,phone:value,password,phone_confirm:true,
      app_metadata:{desii_auth_bridge:BRIDGE_PROVIDER,desii_test_fixture:true}});
      assert.equal(error,null,'Fixture creation');createdId=data.user.id;creates++;return data.user;},
    async signIn(value,password){const c=createClient(url,pub.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
      const{data,error}=await c.auth.signInWithPassword({phone:value,password});assert.equal(error,null,'Native Auth password exchange');
      return{access_token:data.session.access_token,refresh_token:data.session.refresh_token};},
  };
  const session=await issueWidgetSession(phone,true,secrets.DESII_WIDGET_SESSION_SECRET,backend);
  const restored=await client.auth.setSession(session);assert.equal(restored.error,null,'Session installation');
  const actual=await client.auth.getUser();assert.equal(actual.error,null,'Signed Auth token');assert.equal(actual.data.user.id,createdId);
  assert.ok(actual.data.user.phone_confirmed_at);results.nativeSession=true;
  const again=await issueWidgetSession(phone,false,secrets.DESII_WIDGET_SESSION_SECRET,backend);
  assert.equal(creates,1);assert.ok(again.access_token);results.repeatIdentityStable=true;
  const rows=await client.from('shop_members').select('uid');assert.equal(rows.error,null,'Authenticated RLS query');assert.deepEqual(rows.data,[]);
  results.unassignedUserHasNoShopMembership=true;
  const refreshed=await client.auth.refreshSession();assert.equal(refreshed.error,null,'Session refresh');results.refresh=true;
  const refreshToken=refreshed.data.session.refresh_token;
  const out=await client.auth.signOut({scope:'global'});assert.equal(out.error,null,'Logout');
  const denied=await client.auth.refreshSession({refresh_token:refreshToken});assert.ok(denied.error,'Logged-out refresh token must be rejected');results.logoutRevokesRefresh=true;
  const anon=createClient(url,pub.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
  assert.ok((await anon.rpc('desii_provision_identity')).error,'Anonymous identity provisioning must be denied');results.anonymousProvisioningDenied=true;
}catch{process.exitCode=1;results.primitiveTestPassed=false;console.log('Staging Auth primitive test failed; private SDK output suppressed.');}
finally{
  if(createdId){const{error}=await admin.auth.admin.deleteUser(createdId);results.authFixtureRemoved=!error;if(error)process.exitCode=1;}
}
if(!process.exitCode)results.primitiveTestPassed=true;
console.log(JSON.stringify(results));

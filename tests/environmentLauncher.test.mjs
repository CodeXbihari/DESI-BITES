import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
const run=(...args)=>spawnSync(process.execPath,['--experimental-strip-types','scripts/with-environment.mjs',...args],{encoding:'utf8',env:{...process.env,EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'inherited-must-not-win',EXPO_PUBLIC_DESII_ENVIRONMENT:'production'}});
test('launcher validates selected staging file instead of inherited production settings', {skip:!existsSync('.env.staging')},()=>{
 const result=run('staging','--check');assert.equal(result.status,0,result.stderr);
 const body=JSON.parse(result.stdout);assert.equal(body.environment,'staging');assert.equal(body.configurationValid,true);
 assert.equal(body.authenticationVerified,false);assert.ok(!result.stdout.includes('inherited-must-not-win'));
 assert.ok(!result.stdout.includes('sb_publishable_'));
});
test('launcher rejects unknown environment before starting Expo',()=>{
 const result=run('arbitrary','--check');assert.notEqual(result.status,0);assert.match(result.stderr,/Choose development, staging or production/);
});

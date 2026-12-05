import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
test('explicit dotenv-disabled launch resolves virtual client environment to serializer values',()=>{
 const old=process.env.EXPO_NO_DOTENV;process.env.EXPO_NO_DOTENV='1';
 try{
  const config=require('../metro.config.js');
  const result=config.resolver.resolveRequest({resolveRequest(){throw Error('Must not resolve dotenv virtual module');}},'expo/virtual/env','web');
  assert.equal(result.type,'sourceFile');assert.ok(result.filePath.endsWith('/config/explicitClientEnvironment.js'));
 }finally{if(old===undefined)delete process.env.EXPO_NO_DOTENV;else process.env.EXPO_NO_DOTENV=old;}
});
test('ordinary development keeps Expo default resolution',()=>{
 const old=process.env.EXPO_NO_DOTENV;delete process.env.EXPO_NO_DOTENV;
 try{
  const config=require('../metro.config.js');let requested;
  const fallback={type:'sourceFile',filePath:'/synthetic/expo/virtual/env.js'};
  const result=config.resolver.resolveRequest({resolveRequest(_c,name){requested=name;return fallback;}},'expo/virtual/env','web');
  assert.equal(requested,'expo/virtual/env');assert.deepEqual(result,fallback);
 }finally{if(old===undefined)delete process.env.EXPO_NO_DOTENV;else process.env.EXPO_NO_DOTENV=old;}
});

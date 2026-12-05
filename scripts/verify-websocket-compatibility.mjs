// Loopback-only interoperability check for patched ws and faye/websocket-driver.
import { createRequire } from 'node:module';
import { once } from 'node:events';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {Server}=require('ws');const Faye=require('faye-websocket');
const server=new Server({host:'127.0.0.1',port:0});
await once(server,'listening');
server.on('connection',socket=>socket.on('message',data=>socket.send(data)));
const client=new Faye.Client(`ws://127.0.0.1:${server.address().port}`);
try{
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('WebSocket compatibility timeout')),10000);
  client.on('open',()=>client.send('desii-synthetic-echo'));
  client.on('error',error=>{clearTimeout(timer);reject(error);});
  client.on('message',event=>{clearTimeout(timer);try{assert.equal(event.data,'desii-synthetic-echo');resolve();}catch(error){reject(error);}});
 });
 console.log('Patched ws ↔ faye/websocket-driver loopback echo passed.');
}finally{client.close();for(const socket of server.clients)socket.terminate();await new Promise(resolve=>server.close(resolve));}

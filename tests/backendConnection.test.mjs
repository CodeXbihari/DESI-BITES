import test from 'node:test';
import assert from 'node:assert/strict';
import { startBackendConnection } from '../src/services/backendConnection.ts';
const flush = () => new Promise(resolve => setImmediate(resolve));

test('backend connection publishes only the loaded authenticated backend', async () => {
  const states = []; const backend = { shop: 'synthetic' };
  const cancel = startBackendConnection('a', async () => backend, s => states.push(s));
  await flush(); cancel();
  assert.deepEqual(states, [{ uid: 'a', loading: true }, { uid: 'a', backend, loading: false }]);
});
test('backend failure stays an explicit failure without leaking provider details', async () => {
  const states = [];
  startBackendConnection('a', async () => { throw Error('sensitive provider detail'); }, s => states.push(s));
  await flush();
  assert.equal(states.at(-1).loading, false);
  assert.match(states.at(-1).error, /could not connect/);
  assert.equal(states.at(-1).backend, undefined);
  assert.doesNotMatch(JSON.stringify(states), /sensitive/);
});
test('timeout offers recovery and ignores a late successful response', async () => {
  const states = []; let resolve;
  startBackendConnection('a', () => new Promise(r => { resolve = r; }), s => states.push(s), 5);
  await new Promise(r => setTimeout(r, 20));
  assert.match(states.at(-1).error, /too long/);
  resolve({ shop: 'late' }); await flush();
  assert.equal(states.length, 2);
  assert.equal(states.at(-1).backend, undefined);
});
test('account switch cleanup prevents an old backend from entering the new session', async () => {
  const states = []; let resolve;
  const cancel = startBackendConnection('old', () => new Promise(r => { resolve = r; }), s => states.push(s));
  await flush(); cancel(); resolve({ shop: 'old-shop' }); await flush();
  assert.deepEqual(states, [{ uid: 'old', loading: true }]);
});

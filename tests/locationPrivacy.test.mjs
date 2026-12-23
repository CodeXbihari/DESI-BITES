import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LOCATION_MAP_PROVIDER_NOTICE } from '../src/features/location/locationContracts.ts';

test('location sharing consent discloses the map providers that may process shared coordinates', async () => {
  const component = await readFile(new URL('../src/features/location/ForegroundLocationShare.tsx', import.meta.url), 'utf8');
  assert.match(LOCATION_MAP_PROVIDER_NOTICE, /Tracking maps use Mappls on configured Android and web builds, and Apple Maps on iOS/);
  assert.match(LOCATION_MAP_PROVIDER_NOTICE, /external directions sends the destination/);
  assert.match(component, /<Text style=\{styles\.body\}>\{LOCATION_MAP_PROVIDER_NOTICE\}<\/Text>/);
  assert.match(component, /requestBackgroundPermissionsAsync\(\)/);
  assert.match(component, /Background access is off/);
});

test('location share records declare expiry cleanup without relying on client access', async () => {
  const config = JSON.parse(await readFile(new URL('../firestore.indexes.json', import.meta.url), 'utf8'));
  assert.ok(config.fieldOverrides.some(entry => entry.collectionGroup === 'locationShares' && entry.fieldPath === 'expiresAt' && entry.ttl === true));
});

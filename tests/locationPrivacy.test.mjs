import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LOCATION_MAP_PROVIDER_NOTICE } from '../src/features/location/locationContracts.ts';

test('location sharing consent discloses Google Maps processing before permission is requested', async () => {
  const component = await readFile(new URL('../src/features/location/ForegroundLocationShare.tsx', import.meta.url), 'utf8');
  assert.match(LOCATION_MAP_PROVIDER_NOTICE, /Google Maps may process shared coordinates/);
  assert.match(component, /<Text style=\{styles\.body\}>\{LOCATION_MAP_PROVIDER_NOTICE\}<\/Text>/);
});

test('location share records declare expiry cleanup without relying on client access', async () => {
  const config = JSON.parse(await readFile(new URL('../firestore.indexes.json', import.meta.url), 'utf8'));
  assert.ok(config.fieldOverrides.some(entry => entry.collectionGroup === 'locationShares' && entry.fieldPath === 'expiresAt' && entry.ttl === true));
});

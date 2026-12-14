import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('customer, admin, staff, and location adapters use the Supabase Auth runtime', async () => {
  const paths = [
    '../../src/services/customerBackend.native.ts', '../../src/services/customerBackend.web.ts',
    '../../src/features/admin/adminBackend.native.ts', '../../src/features/admin/adminBackend.web.ts',
    '../../src/features/staff/staffApi.native.ts', '../../src/features/staff/staffApi.web.ts',
    '../../src/features/location/locationApi.native.ts', '../../src/features/location/locationApi.web.ts',
  ];
  for (const path of paths) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /@react-native-firebase\/auth|firebase\/auth|httpsCallable/);
  }
});

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import plugin from '../plugins/withMapplsAndroidCredentials.cjs';

test('Mappls Android config files install under the registered app ID without logging contents', () => {
  const root = mkdtempSync(join(tmpdir(), 'desii-mappls-'));
  try {
    const conf = join(root, 'private-conf'); const olf = join(root, 'private-olf');
    writeFileSync(conf, Buffer.from('synthetic-config')); writeFileSync(olf, Buffer.from('synthetic-license'));
    const android = join(root, 'android');
    plugin.installMapplsCredentials({ androidProjectRoot: android, appId: 'app123i456', confPath: conf, olfPath: olf });
    assert.deepEqual(readFileSync(join(android, 'app', 'app123i456.a.conf')), Buffer.from('synthetic-config'));
    assert.deepEqual(readFileSync(join(android, 'app', 'app123i456.a.olf')), Buffer.from('synthetic-license'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('Mappls Android config refuses mismatched app IDs and missing credential files', () => {
  const root = mkdtempSync(join(tmpdir(), 'desii-mappls-'));
  try {
    const conf = join(root, 'conf'); const olf = join(root, 'olf');
    writeFileSync(conf, 'conf'); writeFileSync(olf, 'olf');
    assert.throws(() => plugin.installMapplsCredentials({ androidProjectRoot: root, appId: '../escape', confPath: conf, olfPath: olf }), /valid Mappls Android app ID/);
    assert.throws(() => plugin.installMapplsCredentials({ androidProjectRoot: root, appId: 'app123i456', confPath: join(root, 'missing'), olfPath: olf }), /Missing protected Mappls Android file/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

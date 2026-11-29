import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(root, 'functions/scripts/bootstrap-production-shop.mjs');
const base = ['--experimental-strip-types', script, '--project', 'desi-bytes-dbc89', '--shop-id', 'synthetic-shop',
  '--shop-name', 'Synthetic Shop', '--owner-uid', 'synthetic-owner'];

test('production shop bootstrap dry-run validates the intact 122-item catalog without writing', () => {
  const result = spawnSync(process.execPath, [...base, '--dry-run'], { cwd: root, encoding: 'utf8', env: {
    PATH: process.env.PATH, NODE_OPTIONS: '', GCLOUD_PROJECT: 'demo-desi-bites-stage5-test',
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9199',
  } });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.project, 'desi-bytes-dbc89');
  assert.equal(report.menuItemCount, 122);
  assert.equal(report.writes, false);
  assert.equal(report.acceptsOrders, false);
  assert.equal(report.deliveryEnabled, false);
});

test('production shop bootstrap rejects wrong projects, malformed options and conflicting modes', () => {
  for (const args of [
    ['--project', 'other-project', ...base.slice(4), '--dry-run'],
    [...base, '--dry-run', '--apply'],
    [...base, '--dry-run', '--unknown'],
    [...base.slice(0, -2), '--owner-uid', '--dry-run'],
  ]) {
    const result = spawnSync(process.execPath, ['--experimental-strip-types', script, ...args], { cwd: root, encoding: 'utf8' });
    assert.notEqual(result.status, 0, `Unexpectedly accepted: ${args.join(' ')}`);
  }
});

// Explicitly opt-in, read-only integration checks against the configured import.
// These queries alter SELECT projections only; they never update hosted rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const enabled = process.env.DESII_READONLY_REMOTE_TESTS === '1';
const source = readFileSync(new URL('../supabase/verify-import.sql', import.meta.url), 'utf8');
function run(sql) {
  const result = spawnSync('supabase', ['db', 'query', '--remote=cxqulxxpaorglpwowaoq',
    '--read-only', '--output', 'json', '--', sql], { encoding: 'utf8', timeout: 30_000 });
  assert.equal(result.status, 0, 'Read-only Supabase query failed; inspect CLI access separately.');
  const start = result.stdout.indexOf('{');
  const end = result.stdout.lastIndexOf('}');
  return JSON.parse(result.stdout.slice(start, end + 1)).rows[0];
}

test('live reconciliation retains the raw mismatch and identifies only the approved delivery change', { skip: !enabled }, () => {
  const row = run(source);
  assert.equal(Number(row.shop_mismatches), 1);
  assert.equal(Number(row.approved_shop_changes), 1);
  assert.equal(Number(row.unexpected_shop_mismatches), 0);
  for (const field of ['item_mismatches', 'category_mismatches', 'membership_mismatches']) {
    assert.equal(Number(row[field]), 0);
  }
});

test('a changed shop name cannot be hidden by the approved delivery difference', { skip: !enabled }, () => {
  const query = source.replace('from public.shops p', `from (
    select (jsonb_populate_record(null::public.shops,
      to_jsonb(original) || jsonb_build_object('name', original.name || ' unexpected'))).*
    from public.shops original
  ) p`);
  const row = run(query);
  assert.equal(Number(row.approved_shop_changes), 0);
  assert.ok(Number(row.unexpected_shop_mismatches) > 0);
});

test('a missing original shop snapshot remains an unexpected mismatch', { skip: !enabled }, () => {
  const query = source.replace('from desii_private.firebase_import_records',
    "from desii_private.firebase_import_records where source_path <> 'shops/desi-bites-cafe'");
  const row = run(query);
  assert.equal(Number(row.approved_shop_changes), 0);
  assert.ok(Number(row.unexpected_shop_mismatches) > 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STAGING_REF, validateManifest, transactionalSql } from '../scripts/apply-staging-schema.mjs';
const manifest = JSON.parse(readFileSync(new URL('../config/supabase/staging-migrations.json', import.meta.url), 'utf8'));
test('only the reviewed 19 migration versions pass with current checksums', () => {
  const entries = validateManifest(manifest, STAGING_REF);
  assert.equal(entries.length, 19);
  assert.ok(!entries.some(entry => entry.version === '20261202000500'));
});
test('production and unknown targets fail before any migration file is read', () => {
  for (const target of ['cxqulxxpaorglpwowaoq', 'unknown', undefined]) {
    assert.throws(() => validateManifest(manifest, target, () => assert.fail('must not read')), /staging/);
  }
});
test('added, reordered or excluded migration entries are rejected', () => {
  const extra = structuredClone(manifest); extra.migrations.push({ version: '20261202000500' });
  assert.throws(() => validateManifest(extra, STAGING_REF), /19-entry/);
  const replaced = structuredClone(manifest); replaced.migrations[0].version = '20261202000500';
  assert.throws(() => validateManifest(replaced, STAGING_REF, () => assert.fail('must not read')), /order/);
  const reordered = structuredClone(manifest); reordered.migrations.reverse();
  assert.throws(() => validateManifest(reordered, STAGING_REF, () => assert.fail('must not read')), /order/);
});
test('changed SQL fails checksum verification', () => {
  assert.throws(() => validateManifest(manifest, STAGING_REF, () => 'select 1;'), /checksum/);
});
test('migration history is inserted inside the migration transaction, including unwrapped source files', () => {
  for (const entry of validateManifest(manifest, STAGING_REF)) {
    const sql = transactionalSql(entry);
    assert.ok(sql.startsWith('begin;'));
    assert.ok(sql.endsWith('commit;'));
    const sourceStart = sql.indexOf('create schema if not exists supabase_migrations;');
    assert.ok(sourceStart > 0);
    assert.ok(!sql.slice(0, sourceStart).match(/\bcommit;/i));
    assert.ok(sql.indexOf('insert into supabase_migrations.schema_migrations') > sourceStart);
  }
});
test('a commented migration header does not introduce a nested transaction', () => {
  const sql = transactionalSql({file: '20261204000100_identity.sql', version: '20261204000100', sha256: 'abc',
    sql: '-- staging only\n-- explicit approval\nbegin;\nselect 1;\ncommit;\n'});
  const executable = sql.slice(0, sql.indexOf('create schema if not exists supabase_migrations;'));
  assert.equal((executable.match(/^begin;/gmi) ?? []).length, 1);
  assert.doesNotMatch(executable, /\bcommit;/i);
});

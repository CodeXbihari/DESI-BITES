import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export const STAGING_REF = 'wfjsjsmbesykvvbcsqft';
const versions = [
  ...Array.from({ length: 8 }, (_, i) => `20261130000${i + 1}00`),
  ...Array.from({ length: 8 }, (_, i) => `20261201000${i + 1}00`),
  '20261202000100', '20261202000200', '20261202000400',
];
export function validateManifest(manifest, ref, read = file => readFileSync(resolve(root, file), 'utf8')) {
  if (ref !== STAGING_REF || manifest.projectRef !== STAGING_REF || manifest.environment !== 'staging') {
    throw new Error('Only the approved isolated staging project is allowed.');
  }
  if (!Array.isArray(manifest.migrations) || manifest.migrations.length !== versions.length) {
    throw new Error('The exact 19-entry migration allowlist is required.');
  }
  return manifest.migrations.map((entry, index) => {
    if (entry.version !== versions[index] || !new RegExp(`^supabase/migrations/${versions[index]}_[a-z0-9_]+\\.sql$`).test(entry.file)) {
      throw new Error('Unexpected migration path, version or order.');
    }
    const sql = read(entry.file);
    if (createHash('sha256').update(sql).digest('hex') !== entry.sha256) {
      throw new Error(`Migration checksum differs: ${entry.version}`);
    }
    return { ...entry, sql };
  });
}

export function transactionalSql(entry) {
  let body = entry.sql;
  if (/^(?:\s|--[^\n]*(?:\n|$))*begin;/i.test(body)) {
    if (!/commit;\s*$/i.test(body)) throw new Error('Unsupported migration transaction boundary.');
    body = body.replace(/^((?:\s|--[^\n]*(?:\n|$))*)begin;\s*/i, '$1').replace(/commit;\s*$/i, '');
  }
  const delimiter = `$source_${entry.sha256}$`;
  if (body.includes(delimiter)) throw new Error('Unexpected source delimiter.');
  const name = entry.file.split('/').pop().replace(/^\d+_/, '').replace(/\.sql$/, '');
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('Invalid migration name.');
  return `begin;
select pg_advisory_xact_lock(4104,1);
${body}
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key, statements text[], name text
);
insert into supabase_migrations.schema_migrations(version,statements,name)
values ('${entry.version}',array[${delimiter}${entry.sql}${delimiter}], '${name}');
commit;`;
}

function cli(args) {
  const result = spawnSync('supabase', args, { cwd: root, encoding: 'utf8', timeout: 90_000, maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`Supabase command failed (status ${result.status}); stopped without continuing.`);
  const raw = result.stdout;
  const start = raw.indexOf('{'), end = raw.lastIndexOf('}');
  return start >= 0 ? JSON.parse(raw.slice(start, end + 1)).rows : [];
}
function query(sql) {
  return cli(['db', 'query', `--remote=${STAGING_REF}`, '--read-only', '--output', 'json', '--', sql]);
}
function main() {
  const args = process.argv.slice(2);
  const ref = args.find(a => a.startsWith('--project-ref='))?.split('=')[1];
  const manifest = JSON.parse(readFileSync(resolve(root, 'config/supabase/staging-migrations.json'), 'utf8'));
  const entries = validateManifest(manifest, ref);
  if (!args.includes('--apply')) {
    console.log(JSON.stringify({ mode: 'preview', projectRef: ref, versions: entries.map(e => e.version), count: entries.length }));
    return;
  }
  if (!args.includes(`--confirm-ref=${STAGING_REF}`)) throw new Error('Explicit staging confirmation is required.');
  const [{ present }] = query("select to_regclass('supabase_migrations.schema_migrations') is not null as present");
  const applied = present ? query("select version,encode(sha256(convert_to(statements[1],'UTF8')),'hex') as sha256 from supabase_migrations.schema_migrations order by version") : [];
  for (const item of applied) {
    const expected = entries.find(e => e.version === item.version);
    if (!expected || expected.sha256 !== item.sha256) throw new Error('Hosted migration history differs from the explicit allowlist.');
  }
  if (!applied.length) {
    const [state] = query("select count(*)::integer as tables from pg_tables where schemaname in ('public','desii_private')");
    if (state.tables !== 0) throw new Error('Refusing initialization over an untracked application schema.');
  }
  const temporary = mkdtempSync(join(tmpdir(), 'desii-staging-schema-'));
  try {
    for (const entry of entries) {
      if (applied.some(item => item.version === entry.version)) { console.log(`Verified already applied ${entry.version}`); continue; }
      const file = join(temporary, `${entry.version}.sql`);
      writeFileSync(file, transactionalSql(entry), { mode: 0o600 });
      cli(['db', 'query', `--remote=${STAGING_REF}`, '--yes', '--output', 'json', '--file', file]);
      console.log(`Applied ${entry.version}`);
    }
  } finally { rmSync(temporary, { recursive: true, force: true }); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}

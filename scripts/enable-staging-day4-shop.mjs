import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const target = 'wfjsjsmbesykvvbcsqft';
const [project, apply] = process.argv.slice(2);
if (project !== target) throw Error('Only the approved staging project is accepted. Production is rejected.');
const sql = readFileSync(new URL('../supabase/operations/staging-day4-enable-synthetic-shop.sql', import.meta.url), 'utf8');

function query(statement, readOnly) {
  const args = ['db', 'query', `--remote=${target}`, '--output', 'json'];
  if (readOnly) args.push('--read-only');
  else args.push('--yes');
  args.push('--', statement);
  const result = spawnSync('supabase', args, { encoding: 'utf8', timeout: 90000, maxBuffer: 2 * 1024 * 1024 });
  if (result.status !== 0) throw Error('Staging operation failed; raw database diagnostics are withheld.');
  try { return JSON.parse(result.stdout).rows; }
  catch { throw Error('Staging operation returned an invalid result.'); }
}

const check = query("select id,name,accepts_orders,delivery_enabled from public.shops where id='qa3-restaurant'", true);
if (check.length !== 1 || check[0].name !== 'Synthetic Day 3 Restaurant') {
  throw Error('Synthetic shop identity check failed; no change applied.');
}
if (apply !== '--apply-staging') {
  console.log(JSON.stringify({ project: target, shop: check[0].id, applied: false, current: check[0] }));
} else {
  query(sql, false);
  const after = query("select id,accepts_orders,delivery_enabled,latitude,longitude,delivery_radius_meters,delivery_minimum_paise,delivery_fee_paise from public.shops where id='qa3-restaurant'", true);
  if (after.length !== 1 || after[0].accepts_orders !== true || after[0].delivery_enabled !== true
    || Number(after[0].delivery_radius_meters) !== 3000 || Number(after[0].delivery_minimum_paise) !== 20000
    || Number(after[0].delivery_fee_paise) !== 0) throw Error('Post-operation verification failed.');
  console.log(JSON.stringify({ project: target, shop: after[0].id, applied: true, productionChanged: false,
    radiusMeters: 3000, minimumPaise: 20000, feePaise: 0 }));
}

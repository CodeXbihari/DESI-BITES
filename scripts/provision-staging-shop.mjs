// Creates only the isolated staging shop. Never copies production records.
import { spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const project = 'wfjsjsmbesykvvbcsqft';
const shop = {
  id: 'desi-bites-staging', name: 'Desii Bites Staging',
  currency: 'INR', timezone: 'Asia/Kolkata',
  accepts_orders: false, delivery_enabled: false,
  fulfillment_options: ['pickup', 'delivery'], menu_version: 1,
  latitude: 12.916906491090993, longitude: 77.51384859428826,
};
if (process.argv[2] !== '--apply-staging') {
  console.log(JSON.stringify({ project, proposedShop: shop, applied: false }));
} else {
  try {
    const result = spawnSync('supabase', ['projects', 'api-keys', `--remote=${project}`, '--reveal', '--output', 'json'],
      { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
    if (result.status !== 0) throw Error('lookup');
    const raw = JSON.parse(result.stdout);
    const keys = Array.isArray(raw) ? raw : raw.api_keys ?? raw.keys ?? [];
    const key = keys.find(row => row.name === 'service_role')?.api_key;
    if (!key || key.includes('*')) throw Error('credential');
    const client = createClient(`https://${project}.supabase.co`, key,
      { auth: { persistSession: false, autoRefreshToken: false } });
    const existing = await client.from('shops').select('id').eq('id', shop.id).maybeSingle();
    if (existing.error) throw Error('read');
    if (!existing.data) {
      const inserted = await client.from('shops').insert(shop);
      if (inserted.error) throw Error('insert');
    }
    const verified = await client.from('shops')
      .select('id,name,accepts_orders,delivery_enabled,latitude,longitude').eq('id', shop.id).single();
    if (verified.error) throw Error('verify');
    console.log(JSON.stringify({ project, created: !existing.data, shop: verified.data,
      productionChanged: false, menuImported: false, membershipsGranted: false }));
  } catch {
    console.error('Staging shop provisioning failed. Private diagnostics suppressed; no automatic retry.');
    process.exitCode = 1;
  }
}

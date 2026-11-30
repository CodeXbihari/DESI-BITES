import { open } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { isAbsolute } from 'node:path';

const require = createRequire(import.meta.url);
const { getGlobalDefaultAccount } = require('firebase-tools/lib/auth');
const { requireAuth } = require('firebase-tools/lib/requireAuth');
const { Client } = require('firebase-tools/lib/apiv2');

const project = 'desi-bytes-dbc89';
const root = '/v1/projects/' + project + '/databases/(default)/documents';
const output = process.argv[2];
if (process.argv.length !== 3 || !output || !isAbsolute(output) || !output.endsWith('.sql')) {
  throw new Error('Usage: node supabase/export-firebase-import.mjs /absolute/private/path/import.sql');
}
if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Remove emulator environment variables before exporting the live shop.');
}

const rows = new Map();
function add(table, row) {
  if (!rows.has(table)) rows.set(table, []);
  rows.get(table).push(row);
}
function rawString(value) { return "'" + String(value).replaceAll("'", "''") + "'"; }
function sql(value) {
  if (value === null) return 'null';
  if (value === undefined) throw new Error('Missing required source field.');
  if (Array.isArray(value)) return 'array[' + value.map(sql).join(', ') + ']';
  if (typeof value === 'object') return rawString(JSON.stringify(value)) + '::jsonb';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return rawString(value);
}
function decode(value) {
  const [kind] = Object.keys(value);
  switch (kind) {
    case 'nullValue': return null;
    case 'booleanValue': case 'stringValue': case 'timestampValue': case 'doubleValue': return value[kind];
    case 'integerValue': return value.integerValue;
    case 'mapValue': return fields(value.mapValue.fields);
    case 'arrayValue': return (value.arrayValue.values ?? []).map(decode);
    case 'geoPointValue': return value.geoPointValue;
    default: throw new Error('Unsupported source field type ' + kind + '.');
  }
}
function fields(value = {}) {
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, decode(item)]));
}
function audit(d) { return { created_at: d.createdAt, updated_at: d.updatedAt }; }
function address(d) {
  return { label: d.label, address_line: d.addressLine, area: d.area, city: d.city,
    pincode: d.pincode, delivery_instructions: d.deliveryInstructions, ...audit(d) };
}
function projectDocument(path, d) {
  const [collection, id, sub, child, fifth] = path.split('/');
  if (fifth !== undefined || !id || (sub !== undefined && child === undefined)) {
    throw new Error('Unexpected source collection depth.');
  }
  if (collection === 'shops' && !sub) {
    add('public.shops', { id, name: d.name, currency: d.currency, timezone: d.timezone,
      accepts_orders: d.acceptsOrders, delivery_enabled: d.deliveryEnabled,
      fulfillment_options: d.fulfillmentOptions, menu_version: d.menuVersion,
      latitude: d.shopLocation?.latitude ?? null, longitude: d.shopLocation?.longitude ?? null, ...audit(d) });
    for (const zone of d.deliveryZones ?? []) {
      add('public.delivery_zones', { shop_id: id, id: zone.id, name: zone.name, fee_paise: zone.feePaise,
        free_delivery_threshold_paise: zone.freeDeliveryThresholdPaise, minimum_order_paise: zone.minimumOrderPaise,
        active: zone.isActive });
      for (const pincode of zone.pincodes) {
        add('public.delivery_zone_pincodes', { shop_id: id, zone_id: zone.id, zone_active: zone.isActive, pincode });
      }
    }
  } else if (collection === 'shops' && sub === 'private' && child === 'settings') {
    add('desii_private.shop_settings', { shop_id: id, contact_email: d.contactEmail ?? null, updated_at: d.updatedAt });
  } else if (collection === 'shops' && sub === 'members') {
    add('public.shop_members', { shop_id: id, uid: child, role: d.role, active: d.active,
      granted_by: d.grantedBy, granted_at: d.grantedAt });
    if (d.displayName !== undefined || d.phoneNumber !== undefined) {
      add('desii_private.staff_contacts', { shop_id: id, uid: child,
        display_name: d.displayName ?? null, phone_number: d.phoneNumber ?? null });
    }
  } else if (collection === 'shops' && sub === 'menuCategories') {
    add('public.menu_categories', { shop_id: id, id: child, name: d.name, sort_order: d.sortOrder,
      is_active: d.isActive, image_asset_key: d.imageAssetKey, ...audit(d) });
  } else if (collection === 'shops' && sub === 'menuItems') {
    if (d.currency !== 'INR') throw new Error('Unexpected menu currency.');
    add('public.menu_items', { shop_id: id, id: child, category_id: d.categoryId, name: d.name, description: d.description,
      price_paise: d.pricePaise, image_asset_key: d.imageAssetKey, availability_note: d.availabilityNote, is_veg: d.isVeg,
      available: d.available, published: d.published, sort_order: d.sortOrder, revision: d.revision, ...audit(d) });
  } else if (collection === 'users' && !sub) {
    add('public.customer_profiles', { uid: id, display_name: d.displayName, default_address_id: d.defaultAddressId, ...audit(d) });
  } else if (collection === 'users' && sub === 'addresses') {
    add('public.customer_addresses', { uid: id, id: child, ...address(d) });
  } else {
    throw new Error('Source collection is outside the verified migration scope: ' + collection + (sub ? '/' + sub : '') + '.');
  }
}
const tableOrder = ['public.accounts', 'public.shops', 'desii_private.shop_settings', 'public.shop_members',
  'desii_private.staff_contacts', 'public.menu_categories', 'public.menu_items', 'public.customer_addresses',
  'public.customer_profiles', 'public.delivery_zones', 'public.delivery_zone_pincodes', 'desii_private.firebase_import_records'];

async function main() {
  await requireAuth({ ...getGlobalDefaultAccount(), project });
  const db = new Client({ urlPrefix: 'https://firestore.googleapis.com' });
  const auth = new Client({ urlPrefix: 'https://identitytoolkit.googleapis.com' });
  const { body: snapshot } = await db.post(root + ':runQuery', {
    structuredQuery: { from: [{ collectionId: 'shops' }], limit: 1, select: { fields: [{ fieldPath: '__name__' }] } },
  });
  const readTime = snapshot?.[0]?.readTime;
  if (!readTime) throw new Error('Could not obtain a consistent Firestore read time.');

  async function* pages(fetchPage, key) {
    let pageToken;
    do {
      const { body } = await fetchPage(pageToken ? { pageToken } : {});
      yield* body[key] ?? [];
      pageToken = body.nextPageToken;
    } while (pageToken);
  }
  async function walk(parent) {
    for await (const collection of pages(token => db.post(parent + ':listCollectionIds', { readTime, pageSize: 100, ...token }), 'collectionIds')) {
      for await (const document of pages(token => db.get(parent + '/' + encodeURIComponent(collection),
        { queryParams: { readTime, pageSize: 300, showMissing: true, ...token } }), 'documents')) {
        const path = document.name.split('/documents/')[1];
        if (document.createTime) {
          projectDocument(path, fields(document.fields));
          add('desii_private.firebase_import_records', { source_path: path, document });
        }
        await walk('/v1/' + document.name);
      }
    }
  }
  await walk(root);
  for await (const user of pages(token => auth.get('/v1/projects/' + project + '/accounts:batchGet',
    { queryParams: { maxResults: 1000, ...token } }), 'users')) {
    // Firebase holds the sign-in records. Copy only the principal ID and creation time.
    if (!user.localId || !user.createdAt) throw new Error('Firebase account is missing its UID or creation time.');
    add('public.accounts', { uid: user.localId, created_at: new Date(Number(user.createdAt)).toISOString() });
  }
  if (!rows.get('public.shops')?.some(shop => shop.id === 'desi-bites-cafe')) {
    throw new Error('The configured shop was absent from the source snapshot.');
  }

  const statements = ['begin;', 'set local standard_conforming_strings = on;'];
  for (const table of tableOrder) {
    const records = rows.get(table) ?? [];
    if (!records.length) continue;
    const columns = Object.keys(records[0]);
    const tuples = records.map(row => '(' + columns.map(column => {
      const literal = sql(row[column]);
      return column === 'fulfillment_options' ? literal + '::public.desii_fulfillment[]' : literal;
    }).join(', ') + ')');
    statements.push('insert into ' + table + ' (' + columns.join(', ') + ') values\n' + tuples.join(',\n') + ';');
  }
  // Every insert must succeed. A conflict or failed constraint aborts the whole
  // import before any existing row can be overwritten.
  statements.push('commit;');
  const file = await open(output, 'wx', 0o600);
  try { await file.writeFile(statements.join('\n\n') + '\n'); }
  finally { await file.close(); }
  console.log(JSON.stringify({ readTime, rows: Object.fromEntries([...rows].map(([table, entries]) => [table, entries.length])) }));
}

main().catch(error => {
  const details = error.name === 'FirebaseError' ? 'Firebase export failed; check source privileges and API status.' : error.message;
  console.error(details);
  process.exitCode = 1;
});

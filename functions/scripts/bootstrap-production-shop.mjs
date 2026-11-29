import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { catalogMenuSeed } from '../../src/services/customerMenu.ts';
import { PRODUCTION_PROJECT_ID } from '../src/backendRuntime.ts';

const require = createRequire(import.meta.url);
const usage = 'Usage: node --experimental-strip-types functions/scripts/bootstrap-production-shop.mjs --project desi-bytes-dbc89 --shop-id OWNER_CHOSEN_ID --shop-name "Café name" --owner-uid VERIFIED_FIREBASE_UID [--contact-email PRIVATE_EMAIL] [--dry-run|--apply]';
const valuedFlags = new Set(['project', 'shop-id', 'shop-name', 'owner-uid', 'contact-email']);
const booleanFlags = new Set(['dry-run', 'apply']);
const input = {};
for (let index = 2; index < process.argv.length; index += 1) {
  const token = process.argv[index];
  if (!token.startsWith('--')) throw new Error(`Unexpected argument: ${token}.\n${usage}`);
  const key = token.slice(2);
  if (Object.hasOwn(input, key) || !valuedFlags.has(key) && !booleanFlags.has(key)) throw new Error(`Unknown or repeated option: ${token}.\n${usage}`);
  if (booleanFlags.has(key)) input[key] = true;
  else {
    const value = process.argv[++index];
    if (!value || value.startsWith('--')) throw new Error(`Option ${token} needs a value.\n${usage}`);
    input[key] = value;
  }
}
if (input.project !== PRODUCTION_PROJECT_ID) throw new Error(`Refusing project. Expected ${PRODUCTION_PROJECT_ID}.\n${usage}`);
for (const key of ['shop-id', 'shop-name', 'owner-uid']) if (typeof input[key] !== 'string' || !input[key].trim()) throw new Error(usage);
if (!/^[A-Za-z0-9_-]{1,128}$/.test(input['shop-id']) || input['shop-id'] === 'demo-desi-bites') throw new Error('Choose a non-demo shop document ID.');
if (!/^[A-Za-z0-9_-]{1,128}$/.test(input['owner-uid'])) throw new Error('Owner UID is invalid.');
if (Boolean(input['dry-run']) === Boolean(input.apply)) throw new Error('Choose exactly one of --dry-run or --apply.');

const catalog = JSON.parse(await readFile(new URL('../../src/data/restaurantMenu.json', import.meta.url), 'utf8'));
const seed = catalogMenuSeed(catalog);
if (seed.items.length !== 122 || new Set(seed.items.map(item => item.id)).size !== 122) throw new Error('Expected the preserved 122-item menu with unique IDs.');
const shopId = input['shop-id'].trim(), ownerUid = input['owner-uid'].trim(), shopName = input['shop-name'].trim();
if (shopName.length > 200) throw new Error('Shop name is too long.');
if (input['contact-email'] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input['contact-email'])) throw new Error('Private contact email is invalid.');

if (input['dry-run']) {
  process.stdout.write(JSON.stringify({ project: PRODUCTION_PROJECT_ID, shopId, shopName, ownerUid, privateContactEmailProvided: Boolean(input['contact-email']), menuItemCount: seed.items.length, categoryCount: seed.categories.length, deliveryZones: 0, acceptsOrders: false, deliveryEnabled: false, writes: false }, null, 2) + '\n');
  process.exit(0);
}

const { getApps, initializeApp, applicationDefault } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const app = getApps().find(candidate => candidate.name === '[DEFAULT]') ?? initializeApp({ projectId: PRODUCTION_PROJECT_ID, credential: applicationDefault() });
if (app.options.projectId !== PRODUCTION_PROJECT_ID) throw new Error('Admin SDK project mismatch.');
const auth = getAuth(app), db = getFirestore(app);
const owner = await auth.getUser(ownerUid);
if (!owner.phoneNumber) throw new Error('Owner account must be verified through Firebase Phone Auth before provisioning.');

const shop = db.doc(`shops/${shopId}`), ownerMember = shop.collection('members').doc(ownerUid), privateSettings = shop.collection('private').doc('settings');
const existingShop = await shop.get();
if (existingShop.exists) throw new Error('Shop already exists; this importer never overwrites production shop data.');
const timestamp = FieldValue.serverTimestamp();
const batch = db.batch();
batch.create(shop, { name: shopName, currency: 'INR', timezone: 'Asia/Kolkata', acceptsOrders: false, deliveryEnabled: false,
  fulfillmentOptions: ['pickup', 'delivery'], menuVersion: 1, createdAt: timestamp, updatedAt: timestamp });
if (input['contact-email']) batch.create(privateSettings, { contactEmail: input['contact-email'], createdAt: timestamp, updatedAt: timestamp });
batch.create(ownerMember, { role: 'owner', active: true, grantedBy: 'controlled-production-provisioning', grantedAt: timestamp });
for (const category of seed.categories) batch.create(shop.collection('menuCategories').doc(category.id), { ...category.data, createdAt: timestamp, updatedAt: timestamp });
for (const item of seed.items) batch.create(shop.collection('menuItems').doc(item.id), { ...item.data, createdAt: timestamp, updatedAt: timestamp });
await batch.commit();
process.stdout.write(JSON.stringify({ project: PRODUCTION_PROJECT_ID, shopId, menuItemCount: seed.items.length, categoryCount: seed.categories.length, ownerMembership: 'active', acceptsOrders: false, deliveryEnabled: false, deliveryZones: 0 }, null, 2) + '\n');

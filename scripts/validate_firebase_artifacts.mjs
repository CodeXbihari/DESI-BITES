import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const readJson = async path => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));
const firebase = await readJson('firebase.production.json');
const indexes = await readJson('firestore.indexes.json');
const rules = await readFile(new URL('../firestore.production.rules', import.meta.url), 'utf8');

assert.equal(firebase.firestore.rules, 'firestore.production.rules');
assert.equal(firebase.firestore.indexes, 'firestore.indexes.json');
assert.equal(firebase.functions.length, 1);
assert.equal(firebase.functions[0].source, 'functions');
assert.equal(firebase.functions[0].codebase, 'desi-bites-production');
assert.equal(firebase.functions[0].runtime, 'nodejs24');
assert.equal(firebase.hosting.public, 'dist');
assert(firebase.hosting.rewrites.some(item => item.destination === '/index.html'));
assert.match(rules, /rules_version\s*=\s*'2'/);
assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
assert.match(rules, /allow create, update, delete: if false;/);

const signature = index => `${index.collectionGroup}|${index.queryScope}|${index.fields.map(field => `${field.fieldPath}:${field.order ?? field.arrayConfig}`).join(',')}`;
const present = new Set(indexes.indexes.map(signature));
const required = [
  'orders|COLLECTION|shopId:ASCENDING,createdAt:ASCENDING',
  'orders|COLLECTION|shopId:ASCENDING,status:ASCENDING,createdAt:ASCENDING',
  'orders|COLLECTION|shopId:ASCENDING,createdAt:DESCENDING,__name__:ASCENDING',
  'orders|COLLECTION|shopId:ASCENDING,status:ASCENDING,createdAt:DESCENDING,__name__:ASCENDING',
  'menuItems|COLLECTION|published:ASCENDING,sortOrder:ASCENDING',
  'menuItems|COLLECTION|published:ASCENDING,categoryId:ASCENDING,sortOrder:ASCENDING',
  'menuCategories|COLLECTION|isActive:ASCENDING,sortOrder:ASCENDING',
  'orders|COLLECTION|customerUid:ASCENDING,shopId:ASCENDING,createdAt:DESCENDING,__name__:ASCENDING',
  'orders|COLLECTION|shopId:ASCENDING,delivery.partnerUid:ASCENDING,createdAt:DESCENDING,__name__:ASCENDING',
  'orders|COLLECTION|shopId:ASCENDING,fulfillment:ASCENDING,delivery.status:ASCENDING',
  'orders|COLLECTION|shopId:ASCENDING,fulfillment:ASCENDING,status:ASCENDING',
  'paymentIntents|COLLECTION|shopId:ASCENDING,createdAt:DESCENDING,__name__:ASCENDING',
  'paymentRefunds|COLLECTION|intentId:ASCENDING,createdAt:DESCENDING',
  'paymentRefunds|COLLECTION|providerRefundId:ASCENDING',
];
assert.equal(indexes.indexes.length, required.length, 'Unexpected or missing composite index count.');
for (const entry of required) assert(present.has(entry), `Missing Firestore composite index: ${entry}`);
const requiredOverrides = [
  ['orders', 'items', false], ['orders', 'addressSnapshot', false],
  ['customerOtpChallenges', 'expiresAt', true], ['customerOtpRateLimits', 'expiresAt', true],
  ['locationShares', 'expiresAt', true], ['notificationOutbox', 'expiresAt', true],
  ['customerQuotes', 'expiresAt', true], ['serverRateLimits', 'expiresAt', true],
  ['deliveries', 'expiresAt', true],
];
assert.equal(indexes.fieldOverrides.length, requiredOverrides.length, 'Unexpected or missing Firestore field override count.');
for (const [collectionGroup, fieldPath, ttl] of requiredOverrides) {
  assert(indexes.fieldOverrides.some(item => item.collectionGroup === collectionGroup && item.fieldPath === fieldPath
    && (item.ttl === true) === ttl && Array.isArray(item.indexes) && item.indexes.length === 0),
  `Missing or malformed Firestore field override: ${collectionGroup}.${fieldPath}`);
}
process.stdout.write(`Firebase artifacts valid: production rules/config, ${indexes.indexes.length} composite indexes, ${indexes.fieldOverrides.length} field overrides.\n`);

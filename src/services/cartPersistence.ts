import type { CartItem, CartProduct } from '../types';

const version = 1;
const maximumItems = 100;
const maximumQuantity = 99;
const keyPrefix = '@desii_bites/cart/v1/';

export function customerCartKey(uid: string): string {
  if (typeof uid !== 'string' || !/^[A-Za-z0-9:_-]{1,128}$/.test(uid)) {
    throw new Error('A valid signed-in customer is required for cart storage.');
  }
  return `${keyPrefix}${uid}`;
}

function cartProduct(value: unknown): CartProduct | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const allowed = new Set(['id', 'name', 'price', 'image', 'weight']);
  if (Object.keys(row).some(key => !allowed.has(key))
    || typeof row.id !== 'string' || !/^[A-Za-z0-9:_-]{1,128}$/.test(row.id)
    || typeof row.name !== 'string' || row.name.trim().length < 1 || row.name.length > 160
    || typeof row.price !== 'number' || !Number.isFinite(row.price) || row.price <= 0 || row.price > 1_000_000
    || typeof row.image !== 'string' || row.image.length > 4096
    || (row.weight !== undefined && (typeof row.weight !== 'string' || row.weight.length > 80))) return null;
  return { id: row.id, name: row.name, price: row.price, image: row.image,
    ...(typeof row.weight === 'string' ? { weight: row.weight } : {}) };
}

function cartItems(value: unknown): CartItem[] | null {
  if (!Array.isArray(value) || value.length > maximumItems) return null;
  const seen = new Set<string>();
  const items: CartItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const row = entry as Record<string, unknown>;
    if (Object.keys(row).some(key => !['product', 'quantity'].includes(key))) return null;
    const product = cartProduct(row.product);
    if (!product || seen.has(product.id) || !Number.isSafeInteger(row.quantity)
      || (row.quantity as number) < 1 || (row.quantity as number) > maximumQuantity) return null;
    seen.add(product.id);
    items.push({ product, quantity: row.quantity as number });
  }
  return items;
}

export function decodeCustomerCart(raw: string | null, uid: string): CartItem[] | null {
  if (raw === null) return [];
  if (raw.length > 128_000) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const row = value as Record<string, unknown>;
    if (Object.keys(row).some(key => !['version', 'ownerUid', 'items'].includes(key))
      || row.version !== version || row.ownerUid !== uid) return null;
    return cartItems(row.items);
  } catch { return null; }
}

export function encodeCustomerCart(uid: string, items: CartItem[]): string {
  customerCartKey(uid);
  // Menu adapters may pass a full Product object (category, ratings, display
  // metadata) through the structurally compatible CartProduct type. Persist
  // only the stable cart snapshot fields so those harmless extras do not make
  // every write fail validation and disappear on the next app launch.
  const snapshot = Array.isArray(items) ? items.map(item => ({
    product: {
      id: item?.product?.id,
      name: item?.product?.name,
      price: item?.product?.price,
      image: item?.product?.image,
      ...(typeof item?.product?.weight === 'string' ? { weight: item.product.weight } : {}),
    },
    quantity: item?.quantity,
  })) : items;
  const safe = cartItems(snapshot);
  if (!safe) throw new Error('Cart contents cannot be saved safely.');
  return JSON.stringify({ version, ownerUid: uid, items: safe });
}

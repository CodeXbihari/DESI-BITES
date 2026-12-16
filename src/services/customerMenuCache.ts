import type { SearchMenuItem } from '../data/searchMenuData.ts';

const CACHE_VERSION = 1;
const CACHE_PREFIX = '@desi_customer_menu_v1:';
const MAX_CACHE_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CACHE_BYTES = 1_500_000;

export interface MenuCacheStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

type CachedItem = Omit<SearchMenuItem, 'image'> & { imageAssetKey: string };
type MenuCacheRecord = { version: number; shopId: string; savedAt: number; items: CachedItem[] };

const cacheKey = (shopId: string) => `${CACHE_PREFIX}${encodeURIComponent(shopId)}`;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseItems(value: unknown, resolveImage: (key: string) => string): SearchMenuItem[] | null {
  if (!Array.isArray(value) || value.length > 1000) return null;
  const seen = new Set<string>();
  const items: SearchMenuItem[] = [];
  for (const raw of value) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(raw.id)
      || seen.has(raw.id) || typeof raw.name !== 'string' || typeof raw.category !== 'string'
      || typeof raw.description !== 'string' || typeof raw.price !== 'number'
      || !Number.isFinite(raw.price) || raw.price <= 0 || typeof raw.isVeg !== 'boolean'
      || typeof raw.available !== 'boolean' || typeof raw.availabilityNote !== 'string'
      || typeof raw.imageAssetKey !== 'string') return null;
    if (raw.hindiName !== undefined && typeof raw.hindiName !== 'string') return null;
    try {
      items.push({ id: raw.id, name: raw.name, category: raw.category,
        ...(typeof raw.hindiName === 'string' ? { hindiName: raw.hindiName } : {}),
        description: raw.description, price: raw.price, isVeg: raw.isVeg,
        available: raw.available, availabilityNote: raw.availabilityNote,
        image: resolveImage(raw.imageAssetKey) });
    } catch { return null; }
    seen.add(raw.id);
  }
  return items;
}

export async function readCustomerMenuCache(
  storage: MenuCacheStorage, shopId: string, resolveImage: (key: string) => string,
  now = Date.now(),
): Promise<SearchMenuItem[] | null> {
  const key = cacheKey(shopId);
  try {
    const raw = await storage.getItem(key);
    if (!raw || raw.length > MAX_CACHE_BYTES) return null;
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || value.version !== CACHE_VERSION || value.shopId !== shopId
      || typeof value.savedAt !== 'number' || !Number.isFinite(value.savedAt)
      || value.savedAt > now || now - value.savedAt > MAX_CACHE_AGE_MS) {
      await storage.removeItem(key).catch(() => {});
      return null;
    }
    return parseItems(value.items, resolveImage);
  } catch { return null; }
}

export async function writeCustomerMenuCache(
  storage: MenuCacheStorage, shopId: string, items: readonly SearchMenuItem[],
  imageKeyForUri: (uri: string) => string | undefined, now = Date.now(),
): Promise<void> {
  if (items.length > 1000) return;
  const cached: CachedItem[] = [];
  for (const item of items) {
    const imageAssetKey = imageKeyForUri(item.image);
    if (!imageAssetKey) return;
    const { image: _image, ...fields } = item;
    cached.push({ ...fields, imageAssetKey });
  }
  const serialized = JSON.stringify({ version: CACHE_VERSION, shopId, savedAt: now, items: cached } satisfies MenuCacheRecord);
  if (serialized.length > MAX_CACHE_BYTES) return;
  await storage.setItem(cacheKey(shopId), serialized).catch(() => {});
}

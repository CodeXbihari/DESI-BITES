import { stagingShopOverride } from '../staging/shopContext.ts';
/** Shared identifiers for the current single-shop emulator integration. */
export const DEMO_SHOP_ID = 'demo-desi-bites';

export function requireProductionShopId(value = process.env.EXPO_PUBLIC_DESII_SHOP_ID): string {
  const shopId = (stagingShopOverride() ?? value)?.trim();
  if (!shopId || shopId === DEMO_SHOP_ID || !/^[A-Za-z0-9_-]{1,128}$/.test(shopId)) {
    throw new Error('Production shop configuration is missing. Set EXPO_PUBLIC_DESII_SHOP_ID to the owner-provisioned shop ID.');
  }
  return shopId;
}

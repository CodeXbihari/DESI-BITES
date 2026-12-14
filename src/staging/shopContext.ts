import { requireDemoTarget } from './demoPolicy.ts';
let shop: string | null = null;
/** Called only after the trusted identity RPC has returned the mapped app UID. */
export function applyStagingIdentity(uid: string | null) {
  if (process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH !== '1') { shop = null; return; }
  requireDemoTarget(process.env.EXPO_PUBLIC_DESII_ENVIRONMENT, process.env.EXPO_PUBLIC_SUPABASE_URL, '1');
  shop = uid === 'qa3-owner-b' || uid === 'qa3-agent-b' ? 'desi-bites-staging'
    : uid && ['qa3-customer-a', 'qa3-customer-b', 'qa3-owner', 'qa3-agent'].includes(uid) ? 'qa3-restaurant' : null;
}
export function stagingShopOverride(): string | null {
  if (process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH !== '1') return null;
  requireDemoTarget(process.env.EXPO_PUBLIC_DESII_ENVIRONMENT, process.env.EXPO_PUBLIC_SUPABASE_URL, '1');
  return shop;
}

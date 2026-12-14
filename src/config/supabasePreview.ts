export function isSupabasePreviewEnabled(): boolean {
  if (process.env.EXPO_PUBLIC_DESII_BACKEND !== 'supabase') return false;
  // The standalone Stage 1 build is intentionally non-debuggable, so __DEV__
  // is false even though this is still an isolated staging application. Allow
  // its protected preview workflows only when both staging and the temporary
  // server-authenticated demo mode are explicitly selected.
  const stagingDemo = process.env.EXPO_PUBLIC_DESII_ENVIRONMENT === 'staging'
    && process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH === '1';
  return stagingDemo || (typeof __DEV__ !== 'undefined' && __DEV__);
}

export function isSparkAuthPreviewEnabled(): boolean {
  return isSupabasePreviewEnabled() && process.env.EXPO_PUBLIC_DESII_EDGE_AUTH_ENABLED === '1';
}

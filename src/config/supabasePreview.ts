export function isSupabasePreviewEnabled(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ && process.env.EXPO_PUBLIC_DESII_BACKEND === 'supabase';
}

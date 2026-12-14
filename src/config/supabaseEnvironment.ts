export type SupabaseEnvironment = 'development' | 'staging' | 'production';
export const STAGING_SUPABASE_URL = 'https://wfjsjsmbesykvvbcsqft.supabase.co';
export const PRODUCTION_SUPABASE_URL = 'https://cxqulxxpaorglpwowaoq.supabase.co';

export function requireSupabaseEnvironment(environment: unknown, endpoint: unknown, key: unknown) {
  if (!['development', 'staging', 'production'].includes(String(environment))) {
    throw new Error('Select an explicit Supabase environment.');
  }
  if (typeof endpoint !== 'string' || typeof key !== 'string' || !key.startsWith('sb_publishable_')) {
    throw new Error('The selected environment requires its own Supabase URL and publishable key.');
  }
  if (environment === 'staging' && endpoint !== STAGING_SUPABASE_URL
    || environment === 'production' && endpoint !== PRODUCTION_SUPABASE_URL) {
    throw new Error('Supabase URL does not match the selected environment.');
  }
  if (environment === 'development') {
    const url = new URL(endpoint);
    if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname)
      || !url.port || Number(url.port) < 1024 || url.username || url.password
      || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('Development Supabase must use an explicit local loopback endpoint.');
    }
  }
  return Object.freeze({ environment: environment as SupabaseEnvironment, endpoint, key });
}

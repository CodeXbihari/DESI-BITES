import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { id } from '../validation.ts';
import { createFirebaseAccessToken, type FirebaseTokenUser } from './firebaseSession.ts';
import { isSparkAuthPreviewEnabled } from '../../config/supabasePreview.ts';

export { isSupabasePreviewEnabled } from '../../config/supabasePreview.ts';

let orderSubscriptionId = 0;

export function createSupabaseSession(uid: string, currentUser: () => FirebaseTokenUser | null) {
  const endpoint = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!endpoint || !key?.startsWith('sb_publishable_') || new URL(endpoint).origin !== endpoint
    || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(endpoint)) {
    throw new Error('Supabase URL and publishable key are required.');
  }
  const accessToken = createFirebaseAccessToken(uid, currentUser, isSparkAuthPreviewEnabled()
    ? async token => { const { provisionSparkRole } = await import('../../services/sparkRole'); await provisionSparkRole(token); }
    : undefined);
  const client = createClient(endpoint, key, { accessToken });
  return { client, accessToken };
}

export function subscribeToShopOrders(
  client: SupabaseClient,
  shopId: string,
  refresh: () => void,
  failed: (error: Error) => void,
  mode: 'orders' | 'tracking' = 'orders',
) {
  const filter = `shop_id=eq.${id(shopId)}`;
  let closed = false;
  const onChange = (event: { new: Record<string, unknown> }) => {
    if (!closed && (mode === 'tracking' || event.new.kind !== 'location')) refresh();
  };
  const channel = client.channel(`shop-${mode}-${shopId}-${++orderSubscriptionId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_change_events', filter }, onChange)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'order_change_events', filter }, onChange);
  void client.realtime.setAuth().then(() => {
    if (closed) return;
    channel.subscribe((status, error) => {
      if (closed) return;
      if (status === 'SUBSCRIBED') refresh();
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') failed(error ?? new Error('Realtime connection interrupted.'));
    });
  }).catch(error => {
    if (!closed) failed(error instanceof Error ? error : new Error('Realtime authorization failed.'));
  });
  return () => { closed = true; void client.removeChannel(channel); };
}

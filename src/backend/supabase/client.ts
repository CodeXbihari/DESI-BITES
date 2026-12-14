import type { SupabaseClient } from '@supabase/supabase-js';
import { id } from '../validation.ts';
import { supabaseAuthRuntime } from '../../services/supabaseAuthRuntime';
import type { BackendTokenUser } from './sessionUser';

export function isSupabasePreviewEnabled(): boolean { return true; }
export function isSparkAuthPreviewEnabled(): boolean { return false; }

export function createSupabaseSession(uid: string, currentUser: () => BackendTokenUser | null) {
  const { client, adapter } = supabaseAuthRuntime();
  if (currentUser()?.uid !== uid || adapter.currentUser()?.uid !== uid) throw new Error('Supabase sign-in changed.');
  return { client, accessToken: () => adapter.accessToken(uid) };
}

let orderSubscriptionId = 0;
export function subscribeToShopOrders(client: SupabaseClient, shopId: string, refresh: () => void,
  failed: (error: Error) => void, mode: 'orders' | 'tracking' = 'orders') {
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
  }).catch(error => { if (!closed) failed(error instanceof Error ? error : new Error('Realtime authorization failed.')); });
  return () => { closed = true; void client.removeChannel(channel); };
}

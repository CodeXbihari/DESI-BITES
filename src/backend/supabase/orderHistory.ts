import type { SupabaseClient } from '@supabase/supabase-js';
import type { Entity, OrderStatusHistory } from '../types';
import { id, integer, validateHistory } from '../validation.ts';
import { postgresInstant } from './postgresInstant.ts';

/** Version cursor keeps history stable while new status events arrive. RLS
 * still decides which order the current session may read. */
export async function readOrderHistoryPage(client: SupabaseClient, orderId: string,
  afterVersion = 0, limit = 25, assertIdentity: () => void = () => {}) {
  integer(afterVersion, 0);
  integer(limit, 1);
  if (limit > 100) throw new Error('History page limit exceeds 100.');
  assertIdentity();
  const { data, error } = await client.from('order_status_history').select('*')
    .eq('order_id', id(orderId)).gt('version', afterVersion).order('version').limit(limit + 1);
  assertIdentity();
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  if (!Array.isArray(data)) throw new Error('Order history could not be loaded.');
  const history: Array<Entity<OrderStatusHistory>> = data.slice(0, limit).map(row => {
    const value = { fromStatus: row.from_status, toStatus: row.to_status,
      actorUid: row.actor_uid, actorRole: row.actor_role, statusVersion: row.version,
      createdAt: postgresInstant(row.created_at) };
    validateHistory(value);
    return { id: String(row.version), data: value };
  });
  return { history, more: data.length > limit };
}

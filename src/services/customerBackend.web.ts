import { supabaseCurrentUser } from './supabaseAuthRuntime';
import { createSupabaseCustomerBackend } from './supabaseCustomerBackend';
import type { CustomerBackend } from './customerBackend';
import { requireProductionShopId } from '../config/shopIds';

export type { CustomerBackend } from './customerBackend';

export async function loadCustomerBackend(uid: string): Promise<CustomerBackend> {
  return createSupabaseCustomerBackend(uid, supabaseCurrentUser, requireProductionShopId());
}

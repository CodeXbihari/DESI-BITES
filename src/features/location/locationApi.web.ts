import { supabaseCurrentUser } from '../../services/supabaseAuthRuntime.ts';
import { createSupabaseLocationApi } from '../../backend/supabase/locationApi.ts';
import { requireProductionShopId } from '../../config/shopIds';
import type { Fulfillment } from '../../backend/types';
import type { LocationPoint, LocationShare } from './locationContracts';

export function createLocationApi(uid: string) {
  return createSupabaseLocationApi(uid, supabaseCurrentUser, requireProductionShopId());
}

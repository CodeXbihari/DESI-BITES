import { supabaseCurrentUser } from '../../services/supabaseAuthRuntime.ts';
import { createSupabaseRoleTransport } from '../../backend/supabase/roleTransport.ts';
import { requireProductionShopId, DEMO_SHOP_ID } from '../../config/shopIds.ts';
import type { Order, Shop, ShopMembership } from '../../backend/types.ts';
import type { Coordinates } from '../maps/coordinates';

export const STAFF_SHOP_ID = DEMO_SHOP_ID;
export interface StaffMember { uid: string; data: ShopMembership }
export interface StaffOrder { id: string; data: Order; destination?: Coordinates; customer?: { displayName: string | null; phoneNumber: string | null } }
export interface StaffAccess { uid: string; role: 'delivery'; displayName: string; email?: string; phoneNumber: string | null; shopLocation?: Shop['shopLocation'] }

export type StaffApi = ReturnType<typeof createStaffApiForSession> & {
  subscribe?: (refresh: () => void) => () => void;
};
export function createStaffApi(uid: string): StaffApi {
  const shopId = requireProductionShopId();
  const transport = createSupabaseRoleTransport(uid, supabaseCurrentUser, shopId);
  return { ...createStaffApiForSession(uid, transport.currentUid, transport.staff, shopId), subscribe: transport.subscribe };
}

export function createStaffApiForSession(uid: string, getUid: () => string | null, invoke: (input: Record<string, unknown>) => Promise<unknown>, shopId = STAFF_SHOP_ID) {
  if (!uid || getUid() !== uid) throw new Error('Supabase identity differs from the signed-in session.');
  const call = async <T>(input: Record<string, unknown>): Promise<T> => {
    if (getUid() !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    return await invoke({ shopId, ...input }) as T;
  };
  return {
    access: () => call<StaffAccess>({ op: 'access' }),
    orders: () => call<{ orders: StaffOrder[] }>({ op: 'orders' }),
    status: (orderId: string, expectedVersion: number, status: string, cashReceived = false) => call<{ order: StaffOrder; alreadyApplied: boolean }>({ op: 'status', orderId, expectedVersion, status, ...(cashReceived ? { cashReceived } : {}) }),
    team: () => call<{ members: StaffMember[] }>({ op: 'team' }),
    upsert: (staffEmail: string, displayName: string, active: boolean) => call<StaffMember>({ op: 'upsertStaff', staffEmail, displayName, active }),
    setActive: (staffUid: string, active: boolean) => call<StaffMember>({ op: 'staffActive', staffUid, active }),
    remove: (staffUid: string) => call<{ uid: string; removed: true }>({ op: 'removeStaff', staffUid }),
    assign: (orderId: string, staffUid: string) => call<StaffOrder>({ op: 'assign', orderId, staffUid }),
  };
}

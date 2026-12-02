import { isSupabasePreviewEnabled } from '../../backend/supabase/client.ts';
import { createSupabaseRoleTransport } from '../../backend/supabase/roleTransport.ts';
import { httpsCallable } from 'firebase/functions';
import { getCustomerEmulator } from '../../config/customerEmulator.web.ts';
import { customerEmulatorEnabled } from '../../config/customerEmulator.ts';
import { getWebAuth, getWebFunctions } from '../../config/firebase.web.ts';
import { requireProductionShopId, DEMO_SHOP_ID } from '../../config/shopIds.ts';
import type { Order, Shop, ShopMembership } from '../../backend/types.ts';
import type { Coordinates } from '../maps/coordinates';

export const STAFF_SHOP_ID = DEMO_SHOP_ID;
export interface StaffMember { uid: string; data: ShopMembership }
export interface StaffOrder { id: string; data: Order; destination?: Coordinates; customer?: { displayName: string | null; phoneNumber: string | null } }
export interface StaffAccess { uid: string; role: 'delivery'; displayName: string; phoneNumber: string; shopLocation?: Shop['shopLocation'] }

export function createStaffApi(uid: string) {
  const emulator = customerEmulatorEnabled();
  const auth = emulator ? getCustomerEmulator().auth : getWebAuth();
  const supabase = !emulator && isSupabasePreviewEnabled()
    ? createSupabaseRoleTransport(uid, () => auth.currentUser, requireProductionShopId()) : undefined;
  const shopId = emulator ? STAFF_SHOP_ID : requireProductionShopId();
  const pinManage = async (operation: 'upsert' | 'remove', phoneNumber: string, pin?: string, displayName?: string) => {
    const user = auth.currentUser;
    if (!supabase || !user || user.uid !== uid) throw new Error('Delivery PIN management requires an active Supabase owner session.');
    const { manageDeliveryPin } = await import('../../services/staffPinAuth');
    return manageDeliveryPin({ operation, shopId, phoneNumber, ...(pin ? { pin } : {}), ...(displayName ? { displayName } : {}) }, await user.getIdToken());
  };
  if (supabase) return { ...createStaffApiForSession(uid, supabase.currentUid, supabase.staff, shopId), subscribe: supabase.subscribe,
    upsertByPhone: (phoneNumber: string, pin: string, displayName: string) => pinManage('upsert', phoneNumber, pin, displayName),
    removeByPhone: (phoneNumber: string) => pinManage('remove', phoneNumber) };
  const functions = emulator ? getCustomerEmulator().functions : getWebFunctions();
  return { subscribe: undefined, ...createStaffApiForSession(uid, () => auth.currentUser?.uid ?? null,
    input => httpsCallable<Record<string, unknown>, never>(functions, 'staffManage')(input).then(result => result.data),
    shopId), upsertByPhone: (phoneNumber: string, pin: string, displayName: string) => pinManage('upsert', phoneNumber, pin, displayName),
    removeByPhone: (phoneNumber: string) => pinManage('remove', phoneNumber) };
}

export function createStaffApiForSession(uid: string, getUid: () => string | null, invoke: (input: Record<string, unknown>) => Promise<unknown>, shopId = STAFF_SHOP_ID) {
  if (!uid || getUid() !== uid) throw new Error('Firebase identity differs from the signed-in session.');
  const call = async <T>(input: Record<string, unknown>): Promise<T> => {
    if (getUid() !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    return await invoke({ shopId, ...input }) as T;
  };
  return {
    access: () => call<StaffAccess>({ op: 'access' }),
    orders: () => call<{ orders: StaffOrder[] }>({ op: 'orders' }),
    status: (orderId: string, expectedVersion: number, status: string, cashReceived = false) => call<{ order: StaffOrder; alreadyApplied: boolean }>({ op: 'status', orderId, expectedVersion, status, ...(cashReceived ? { cashReceived } : {}) }),
    team: () => call<{ members: StaffMember[] }>({ op: 'team' }),
    upsert: (staffUid: string, displayName: string, active: boolean) => call<StaffMember>({ op: 'upsertStaff', staffUid, displayName, active }),
    setActive: (staffUid: string, active: boolean) => call<StaffMember>({ op: 'staffActive', staffUid, active }),
    remove: (staffUid: string) => call<{ uid: string; removed: true }>({ op: 'removeStaff', staffUid }),
    assign: (orderId: string, staffUid: string) => call<StaffOrder>({ op: 'assign', orderId, staffUid }),
  };
}

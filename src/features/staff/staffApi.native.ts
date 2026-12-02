import { isSupabasePreviewEnabled } from '../../backend/supabase/client.ts';
import { createSupabaseRoleTransport } from '../../backend/supabase/roleTransport.ts';
import { getAuth } from '@react-native-firebase/auth';
import { invokeNativeCallable } from './nativeCallable';
import type { StaffAccess, StaffMember, StaffOrder } from './staffApi.web';
import { DEMO_SHOP_ID, requireProductionShopId } from '../../config/shopIds';

export function createStaffApi(uid: string) {
  const auth = getAuth();
  const { NativeModules } = require('react-native') as typeof import('react-native');
  const supabase = NativeModules.DesiiStage1Runtime == null && !auth.emulatorConfig && isSupabasePreviewEnabled()
    ? createSupabaseRoleTransport(uid, () => auth.currentUser, requireProductionShopId()) : undefined;
  const shopId = NativeModules.DesiiStage1Runtime != null ? DEMO_SHOP_ID : requireProductionShopId();
  const getUid = () => auth.currentUser?.uid ?? null;
  if (getUid() !== uid) throw new Error('Firebase identity differs from the signed-in session.');
  const call = async <T>(input: Record<string, unknown>): Promise<T> => {
    if (getUid() !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    if (supabase) return await supabase.staff(input) as T;
    return invokeNativeCallable<T>('staffManage', { shopId, ...input }, () => {
      const user = auth.currentUser;
      return user ? { uid: user.uid, getIdToken: () => user.getIdToken() } : null;
    });
  };
  const pinManage = async (operation: 'upsert' | 'remove', phoneNumber: string, pin?: string, displayName?: string) => {
    const user = auth.currentUser;
    if (!supabase || !user || user.uid !== uid) throw new Error('Delivery PIN management requires an active Supabase owner session.');
    const { manageDeliveryPin } = await import('../../services/staffPinAuth');
    return manageDeliveryPin({ operation, shopId, phoneNumber, ...(pin ? { pin } : {}), ...(displayName ? { displayName } : {}) }, await user.getIdToken());
  };
  return {
    subscribe: supabase?.subscribe,
    access: () => call<StaffAccess>({ op: 'access' }),
    orders: () => call<{ orders: StaffOrder[] }>({ op: 'orders' }),
    status: (orderId: string, expectedVersion: number, status: string, cashReceived = false) => call<{ order: StaffOrder; alreadyApplied: boolean }>({ op: 'status', orderId, expectedVersion, status, ...(cashReceived ? { cashReceived } : {}) }),
    team: () => call<{ members: StaffMember[] }>({ op: 'team' }),
    upsert: (staffUid: string, displayName: string, active: boolean) => call<StaffMember>({ op: 'upsertStaff', staffUid, displayName, active }),
    setActive: (staffUid: string, active: boolean) => call<StaffMember>({ op: 'staffActive', staffUid, active }),
    remove: (staffUid: string) => call<{ uid: string; removed: true }>({ op: 'removeStaff', staffUid }),
    upsertByPhone: (phoneNumber: string, pin: string, displayName: string) => pinManage('upsert', phoneNumber, pin, displayName),
    removeByPhone: (phoneNumber: string) => pinManage('remove', phoneNumber),
    assign: (orderId: string, staffUid: string) => call<StaffOrder>({ op: 'assign', orderId, staffUid }),
  };
}

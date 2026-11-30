import { isSupabasePreviewEnabled } from '../../backend/supabase/client.ts';
import { createSupabaseRoleTransport } from '../../backend/supabase/roleTransport.ts';
import { getAuth } from '@react-native-firebase/auth';
import { invokeNativeCallable } from './nativeCallable';
import type { StaffMember, StaffOrder } from './staffApi.web';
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
  return {
    subscribe: supabase?.subscribe,
    access: () => call<{ uid: string; role: 'delivery'; displayName: string; phoneNumber: string }>({ op: 'access' }),
    orders: () => call<{ orders: StaffOrder[] }>({ op: 'orders' }),
    status: (orderId: string, expectedVersion: number, status: string) => call<{ order: StaffOrder; alreadyApplied: boolean }>({ op: 'status', orderId, expectedVersion, status }),
    team: () => call<{ members: StaffMember[] }>({ op: 'team' }),
    upsert: (staffUid: string, displayName: string, active: boolean) => call<StaffMember>({ op: 'upsertStaff', staffUid, displayName, active }),
    setActive: (staffUid: string, active: boolean) => call<StaffMember>({ op: 'staffActive', staffUid, active }),
    remove: (staffUid: string) => call<{ uid: string; removed: true }>({ op: 'removeStaff', staffUid }),
    assign: (orderId: string, staffUid: string) => call<StaffOrder>({ op: 'assign', orderId, staffUid }),
  };
}

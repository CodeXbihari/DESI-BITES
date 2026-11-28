import { getAuth } from '@react-native-firebase/auth';
import { invokeNativeCallable } from './nativeCallable';
import { STAFF_SHOP_ID, type StaffMember, type StaffOrder } from './staffApi.web';

export function createStaffApi(uid: string) {
  const auth = getAuth();
  const getUid = () => auth.currentUser?.uid ?? null;
  if (getUid() !== uid) throw new Error('Firebase identity differs from the signed-in session.');
  const call = async <T>(input: Record<string, unknown>): Promise<T> => {
    if (getUid() !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    return invokeNativeCallable<T>('staffManage', { shopId: STAFF_SHOP_ID, ...input }, () => {
      const user = auth.currentUser;
      return user ? { uid: user.uid, getIdToken: () => user.getIdToken() } : null;
    });
  };
  return {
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

import { isSupabasePreviewEnabled } from '../../backend/supabase/client.ts';
import { createSupabaseLocationApi } from '../../backend/supabase/locationApi.ts';
import { getAuth } from '@react-native-firebase/auth';
import type { Fulfillment } from '../../backend/types';
import { invokeNativeCallable } from '../staff/nativeCallable';
import type { LocationPoint, LocationShare } from './locationContracts';
import { DEMO_SHOP_ID, requireProductionShopId } from '../../config/shopIds';

export function createLocationApi(uid: string) {
  const auth = getAuth();
  const { NativeModules } = require('react-native') as typeof import('react-native');
  if (NativeModules.DesiiStage1Runtime == null && !auth.emulatorConfig && isSupabasePreviewEnabled()) {
    return createSupabaseLocationApi(uid, () => auth.currentUser, requireProductionShopId());
  }
  const shopId = NativeModules.DesiiStage1Runtime != null ? DEMO_SHOP_ID : requireProductionShopId();
  if (auth.currentUser?.uid !== uid) throw new Error('Firebase identity differs from the signed-in session.');
  const call = async <T = unknown>(input: Record<string, unknown>): Promise<T> => {
    if (auth.currentUser?.uid !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    return invokeNativeCallable<T>('locationManage', { shopId, ...input }, () => {
      const user = auth.currentUser;
      return user ? { uid: user.uid, getIdToken: () => user.getIdToken() } : null;
    });
  };
  return {
    subscribe: undefined,
    start: (orderId: string, kind: Fulfillment, consent: boolean, estimatedPickupAt?: { seconds: number; nanoseconds: number }) => call({ op: 'start', orderId, kind, consent, ...(kind === 'pickup' && estimatedPickupAt ? { estimatedPickupAt } : {}) }),
    update: (orderId: string, kind: Fulfillment, point: LocationPoint) => call({ op: 'update', orderId, kind, point }),
    stop: (orderId: string, kind: Fulfillment) => call({ op: 'stop', orderId, kind }),
    mine: (orderId: string, kind: Fulfillment) => call<{ active: boolean }>({ op: 'mine', orderId, kind }),
    delivery: (orderId: string) => call<{ location: (LocationPoint & { updatedAt: { seconds: number; nanoseconds: number }; stale: boolean }) | null; shopLocation: { latitude: number; longitude: number } | null; deliveryStatus: string | null }>({ op: 'delivery', orderId }),
    list: async (kind: Fulfillment) => (await call<{ shares: LocationShare[] }>({ op: 'list', kind })).shares,
  };
}

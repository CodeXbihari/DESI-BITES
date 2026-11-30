import { isSupabasePreviewEnabled } from '../../backend/supabase/client.ts';
import { createSupabaseLocationApi } from '../../backend/supabase/locationApi.ts';
import { httpsCallable } from 'firebase/functions';
import { getCustomerEmulator } from '../../config/customerEmulator.web.ts';
import { customerEmulatorEnabled } from '../../config/customerEmulator';
import { getWebAuth, getWebFunctions } from '../../config/firebase.web';
import { DEMO_SHOP_ID, requireProductionShopId } from '../../config/shopIds';
import type { Fulfillment } from '../../backend/types';
import type { LocationPoint, LocationShare } from './locationContracts';

export function createLocationApi(uid: string) {
  const emulator = customerEmulatorEnabled();
  const auth = emulator ? getCustomerEmulator().auth : getWebAuth();
  if (!emulator && isSupabasePreviewEnabled()) {
    return createSupabaseLocationApi(uid, () => auth.currentUser, requireProductionShopId());
  }
  const functions = emulator ? getCustomerEmulator().functions : getWebFunctions();
  const shopId = emulator ? DEMO_SHOP_ID : requireProductionShopId();
  if (auth.currentUser?.uid !== uid) throw new Error('Firebase identity differs from the signed-in session.');
  const invoke = httpsCallable<Record<string, unknown>, unknown>(functions, 'locationManage');
  const call = async <T = unknown>(input: Record<string, unknown>): Promise<T> => {
    if (auth.currentUser?.uid !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    return (await invoke({ shopId, ...input })).data as T;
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

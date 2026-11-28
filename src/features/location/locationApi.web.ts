import { httpsCallable } from 'firebase/functions';
import { getCustomerEmulator } from '../../config/customerEmulator.web.ts';
import type { Fulfillment } from '../../backend/types';
import { LOCATION_SHOP_ID } from './locationContracts';
import type { LocationPoint, LocationShare } from './locationContracts';

export function createLocationApi(uid: string) {
  const { auth, functions } = getCustomerEmulator();
  if (auth.currentUser?.uid !== uid) throw new Error('Firebase identity differs from the signed-in session.');
  const invoke = httpsCallable<Record<string, unknown>, unknown>(functions, 'locationManage');
  const call = async <T = unknown>(input: Record<string, unknown>): Promise<T> => {
    if (auth.currentUser?.uid !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    return (await invoke({ shopId: LOCATION_SHOP_ID, ...input })).data as T;
  };
  return {
    start: (orderId: string, kind: Fulfillment, consent: boolean, estimatedPickupAt?: { seconds: number; nanoseconds: number }) => call({ op: 'start', orderId, kind, consent, ...(kind === 'pickup' && estimatedPickupAt ? { estimatedPickupAt } : {}) }),
    update: (orderId: string, kind: Fulfillment, point: LocationPoint) => call({ op: 'update', orderId, kind, point }),
    stop: (orderId: string, kind: Fulfillment) => call({ op: 'stop', orderId, kind }),
    mine: (orderId: string, kind: Fulfillment) => call<{ active: boolean }>({ op: 'mine', orderId, kind }),
    delivery: (orderId: string) => call<{ location: (LocationPoint & { updatedAt: { seconds: number; nanoseconds: number }; stale: boolean }) | null; shopLocation: { latitude: number; longitude: number } | null; deliveryStatus: string | null }>({ op: 'delivery', orderId }),
    list: async (kind: Fulfillment) => (await call<{ shares: LocationShare[] }>({ op: 'list', kind })).shares,
  };
}

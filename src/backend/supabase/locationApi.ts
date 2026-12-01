import { createSupabaseSession, subscribeToShopOrders } from './client.ts';
import { createSupabaseRepositories, postgresInstant } from './repositories.ts';
import type { FirebaseTokenUser } from './firebaseSession.ts';
import type { Fulfillment } from '../types';
import { id, record } from '../validation.ts';
import type { LocationPoint, LocationShare } from '../../features/location/locationContracts';

export function createSupabaseLocationApi(uid: string, getUser: () => FirebaseTokenUser | null, shopId: string) {
  const { client } = createSupabaseSession(uid, getUser);
  const { repository, order, request } = createSupabaseRepositories(client, uid, () => getUser()?.uid ?? null);
  async function share(orderId: string, kind: Fulfillment, operation: string, extra: Record<string, unknown> = {}) {
    const cancellation = new AbortController();
    const timeout = setTimeout(() => cancellation.abort(), 9000);
    try {
      await request(client.rpc('desii_share_location', { target_order: id(orderId), location_kind: kind, operation, ...extra })
        .abortSignal(cancellation.signal));
    } finally { clearTimeout(timeout); }
  }
  async function read(orderId: string, kind: Fulfillment) {
    const response = await request(client.rpc('desii_read_location', { target_order: id(orderId), location_kind: kind }));
    if (response === null) return null;
    const value = record(response);
    if (typeof value.latitude !== 'number' || typeof value.longitude !== 'number'
      || typeof value.accuracyM !== 'number' || typeof value.stale !== 'boolean') throw new Error('Invalid tracking response.');
    return { latitude: value.latitude, longitude: value.longitude, accuracyM: value.accuracyM,
      stale: value.stale, updatedAt: postgresInstant(value.updatedAt) };
  }
  return {
    start: (orderId: string, kind: Fulfillment, consent: boolean, _pickupAt?: unknown) => share(orderId, kind, 'start', { consent }),
    update: (orderId: string, kind: Fulfillment, point: LocationPoint) => share(orderId, kind, 'update',
      { latitude_value: point.latitude, longitude_value: point.longitude, accuracy_value: point.accuracyM }),
    stop: (orderId: string, kind: Fulfillment) => share(orderId, kind, 'stop'),
    async mine(orderId: string, kind: Fulfillment) {
      return { active: await request(client.rpc('desii_owns_active_location', { target_order: id(orderId), location_kind: kind })) === true };
    },
    async delivery(orderId: string) {
      const result = await order(orderId);
      if (result.data.shopId !== shopId) throw new Error('Tracking does not belong to the configured shop.');
      const [shop, location] = await Promise.all([repository.shop.get(shopId), read(orderId, 'delivery')]);
      return { location, shopLocation: shop?.data.shopLocation ?? null, deliveryStatus: result.data.delivery?.status ?? null };
    },
    async list(kind: Fulfillment): Promise<LocationShare[]> {
      const orders = (await repository.orders.forShop(shopId, { limit: 100 })).filter(item => {
        const data = item.data;
        return data.fulfillment === kind && (kind === 'delivery'
          ? ['picked_up', 'out_for_delivery'].includes(data.delivery?.status ?? '')
          : !['rejected', 'cancelled', 'completed'].includes(data.status));
      });
      return Promise.all(orders.map(async ({ id: orderId, data }) => {
        const location = await read(orderId, kind);
        return { orderId, kind, status: data.status, deliveryStatus: data.delivery?.status ?? null,
          pickupStatus: data.pickupStatus, estimatedPickupAt: data.estimatedPickupAt ?? null,
          destination: data.addressSnapshot, location, updatedAt: location?.updatedAt ?? null,
          stale: location?.stale ?? false, active: !!location };
      }));
    },
    subscribe: (refresh: () => void) => subscribeToShopOrders(client, shopId, refresh, refresh, 'tracking'),
  };
}

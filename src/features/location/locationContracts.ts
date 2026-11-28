import type { Fulfillment } from '../../backend/types';

export interface LocationPoint { latitude: number; longitude: number; accuracyM: number }
export interface LocationShare { orderId: string; kind: Fulfillment; status: string; deliveryStatus: string | null; pickupStatus?: string; estimatedPickupAt: { seconds: number; nanoseconds: number } | null; destination: { addressLine: string; area: string; city: string; pincode: string } | null; location: (LocationPoint & { stale: boolean }) | null; updatedAt: { seconds: number; nanoseconds: number } | null; stale: boolean; active: boolean }
export const LOCATION_SHOP_ID = 'demo-desi-bites';
export const LOCATION_MAP_PROVIDER_NOTICE = 'Google Maps may process shared coordinates when an authorized tracking map is displayed.';

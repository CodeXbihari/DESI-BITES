import type { Fulfillment } from '../../backend/types.ts';
import { DEMO_SHOP_ID } from '../../config/shopIds.ts';

export interface LocationPoint { latitude: number; longitude: number; accuracyM: number }
export interface LocationShare { orderId: string; kind: Fulfillment; status: string; deliveryStatus: string | null; pickupStatus?: string; estimatedPickupAt: { seconds: number; nanoseconds: number } | null; destination: { addressLine: string; area: string; city: string; pincode: string } | null; location: (LocationPoint & { stale: boolean }) | null; updatedAt: { seconds: number; nanoseconds: number } | null; stale: boolean; active: boolean }
export const LOCATION_SHOP_ID = DEMO_SHOP_ID;
export const LOCATION_MAP_PROVIDER_NOTICE = 'Tracking maps use Mappls on configured Android and web builds, and Apple Maps on iOS. Opening external directions sends the destination to the selected map provider.';

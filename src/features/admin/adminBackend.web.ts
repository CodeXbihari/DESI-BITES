import { isSupabasePreviewEnabled } from '../../backend/supabase/client.ts';
import { createSupabaseRoleTransport } from '../../backend/supabase/roleTransport.ts';
import { httpsCallable } from 'firebase/functions';
import { getCustomerEmulator } from '../../config/customerEmulator.web.ts';
import { customerEmulatorEnabled } from '../../config/customerEmulator.ts';
import { getWebAuth, getWebFunctions } from '../../config/firebase.web.ts';
import { requireProductionShopId, DEMO_SHOP_ID } from '../../config/shopIds.ts';
import type { DeliveryAssignment, DeliveryZone, PaymentMethod } from '../../backend/types.ts';

export const DEMO_ADMIN_SHOP_ID = DEMO_SHOP_ID;
export type ShopStatus = 'placed' | 'accepted' | 'rejected' | 'preparing' | 'packed' | 'food_ready' | 'completed' | 'cancelled';
export interface AdminMenuCreate { name: string; description: string; pricePaise: number; availabilityNote: string; isVeg: boolean; available: boolean; categoryId: string }
export interface AdminEntity<T> { id: string; data: T }
export interface AdminOrder {
  shopId: string; customerUid: string; items: Array<{ menuItemId: string; nameSnapshot: string; imageAssetKey: string; unitPricePaise: number; quantity: number; lineTotalPaise: number }>;
  currency: 'INR'; subtotalPaise: number; discountPaise: number; deliveryFeePaise: number; totalPaise: number;
  status: ShopStatus; statusVersion: number; payment: { status: 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded'; method?: PaymentMethod; cashCollectedAt?: { seconds: number; nanoseconds: number } }; fulfillment: 'pickup' | 'delivery'; delivery?: DeliveryAssignment | null;
  estimatedPickupAt?: { seconds: number; nanoseconds: number }; pickupStatus?: 'awaiting_collection' | 'collected' | 'cancelled';
  addressSnapshot: null | { label: string; addressLine: string; area: string; city: string; pincode: string; deliveryInstructions: string };
  createdAt: { seconds: number; nanoseconds: number }; updatedAt: { seconds: number; nanoseconds: number };
}
export interface AdminMenuItem {
  name: string; categoryId: string; pricePaise: number; currency: 'INR'; imageAssetKey: string; description: string;
  availabilityNote: string; isVeg: boolean; available: boolean; published: boolean; sortOrder: number; revision: number;
  createdAt: { seconds: number; nanoseconds: number }; updatedAt: { seconds: number; nanoseconds: number };
}
export interface AdminCategory {
  name: string; sortOrder: number; isActive: boolean; imageAssetKey: string;
  createdAt: { seconds: number; nanoseconds: number }; updatedAt: { seconds: number; nanoseconds: number };
}
export interface AdminCategoryCreate { name: string; imageAssetKey: string }
export interface AdminShop {
  name: string; contactEmail?: string; currency: 'INR'; timezone: 'Asia/Kolkata'; acceptsOrders: boolean; deliveryEnabled: boolean;
  fulfillmentOptions: Array<'pickup' | 'delivery'>; menuVersion: number;
  shopLocation?: { latitude: number; longitude: number } | null;
  deliveryZones?: DeliveryZone[];
  deliveryRadiusMeters?: number;
  createdAt: { seconds: number; nanoseconds: number }; updatedAt: { seconds: number; nanoseconds: number };
}
export interface AdminHistory {
  fromStatus: ShopStatus | null; toStatus: ShopStatus; actorUid: string; actorRole: string; statusVersion: number;
  createdAt: { seconds: number; nanoseconds: number };
}
export interface AdminSnapshot<T> { id: string; data: T }
export interface AdminBootstrap {
  shop: AdminSnapshot<AdminShop>; menu: AdminSnapshot<AdminMenuItem>[]; categories: AdminSnapshot<AdminCategory>[];
  period: string; counts: Record<string, number>;
}
export interface AdminOrderPage { orders: AdminSnapshot<AdminOrder>[]; customers?: Array<{ uid: string; displayName: string | null }>; more: boolean }
export interface AdminOrderDetails {
  order: AdminSnapshot<AdminOrder>; history: AdminSnapshot<AdminHistory>[]; more: boolean;
  customer: { uid: string; displayName: string | null; phoneNumber: string | null };
}

export function createAdminApi(uid: string) {
  const emulator = customerEmulatorEnabled();
  const auth = emulator ? getCustomerEmulator().auth : getWebAuth();
  const supabase = !emulator && isSupabasePreviewEnabled()
    ? createSupabaseRoleTransport(uid, () => auth.currentUser, requireProductionShopId()) : undefined;
  if (supabase) return { ...createAdminApiForSession(uid, supabase.currentUid, supabase.admin, requireProductionShopId(), supabase.payment), subscribe: supabase.subscribe };
  const functions = emulator ? getCustomerEmulator().functions : getWebFunctions();
  return { subscribe: undefined, ...createAdminApiForSession(uid, () => auth.currentUser?.uid ?? null,
    input => httpsCallable<Record<string, unknown>, never>(functions, 'adminManage')(input).then(result => result.data),
    emulator ? DEMO_ADMIN_SHOP_ID : requireProductionShopId(),
    (name, input) => httpsCallable<Record<string, unknown>, never>(functions, name)(input).then(result => result.data)) };
}

export function createAdminApiForSession(uid: string, getUid: () => string | null, invoke: (input: Record<string, unknown>) => Promise<unknown>, shopId = DEMO_ADMIN_SHOP_ID,
  invokeFunction: (name: 'ownerPaymentLedger' | 'reconcileOwnerPayment' | 'requestPaymentRefund', input: Record<string, unknown>) => Promise<unknown> = (_name, input) => invoke({ shopId, ...input })) {
  if (getUid() !== uid) throw new Error('Firebase identity differs from the signed-in session.');
  const call = async <T>(input: Record<string, unknown>): Promise<T> => {
    if (getUid() !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    return await invoke({ shopId, ...input }) as T;
  };
  return {
    access: () => call<{ role: 'owner'; uid: string; shop: AdminSnapshot<AdminShop> }>({ op: 'access' }),
    bootstrap: (period: 'all' | 'today' | 'week' | 'month' = 'today') => call<AdminBootstrap>({ op: 'bootstrap', period }),
    orders: (status: 'all' | ShopStatus = 'all', afterId: string | null = null) => call<AdminOrderPage>({ op: 'orders', status, afterId }),
    customerOrders: (customerUid: string, afterId: string | null = null) => call<AdminOrderPage>({ op: 'customerOrders', customerUid, afterId }),
    order: (orderId: string, historyAfter: number | null = null) => call<AdminOrderDetails>({ op: 'order', orderId, historyAfter }),
    status: (orderId: string, expectedVersion: number, status: ShopStatus) => call<{ order: AdminSnapshot<AdminOrder>; alreadyApplied: boolean }>({ op: 'status', orderId, expectedVersion, status }),
    menu: (item: AdminSnapshot<AdminMenuItem>, patch: Partial<Pick<AdminMenuItem, 'name' | 'description' | 'pricePaise' | 'available' | 'isVeg' | 'availabilityNote' | 'categoryId'>>) => call<AdminSnapshot<AdminMenuItem>>({ op: 'menu', itemId: item.id, expectedRevision: item.data.revision, patch }),
    menuCreate: (item: AdminMenuCreate) => call<AdminSnapshot<AdminMenuItem>>({ op: 'menuCreate', item }),
    category: (category: AdminSnapshot<AdminCategory>, patch: Partial<Pick<AdminCategory, 'name' | 'isActive'>>) => call<AdminSnapshot<AdminCategory>>({ op: 'category', categoryId: category.id, expectedUpdatedAt: category.data.updatedAt, patch }),
    categoryCreate: (category: AdminCategoryCreate) => call<AdminSnapshot<AdminCategory>>({ op: 'categoryCreate', category }),
    shop: (shop: AdminSnapshot<AdminShop>, patch: Partial<Pick<AdminShop, 'acceptsOrders' | 'deliveryEnabled' | 'shopLocation' | 'deliveryZones'>>) => call<AdminSnapshot<AdminShop>>({ op: 'shop', expectedUpdatedAt: shop.data.updatedAt, patch }),
    pickupLifecycle: (orderId: string, status: 'collected' | 'cancelled') => call<{ order: AdminSnapshot<AdminOrder>; alreadyApplied: boolean }>({ op: 'pickupLifecycle', orderId, expectedStatus: 'awaiting_collection', status }),
    cancelDelivery: (orderId: string, expectedVersion: number) => call<{ order: AdminSnapshot<AdminOrder>; alreadyApplied: boolean }>({ op: 'deliveryCancel', orderId, expectedVersion }),
    paymentLedger: (afterId: string | null = null) => callFunction('ownerPaymentLedger', { shopId, afterId }) as Promise<{ payments: Array<Record<string, unknown>>; nextCursor: string | null; more: boolean }>,
    reconcilePayment: (intentId: string) => callFunction('reconcileOwnerPayment', { shopId, intentId }),
    refundPayment: (intentId: string, amountPaise: number, idempotencyKey: string) => callFunction('requestPaymentRefund', { intentId, amountPaise, idempotencyKey }),
  };
  async function callFunction(name: 'ownerPaymentLedger' | 'reconcileOwnerPayment' | 'requestPaymentRefund', input: Record<string, unknown>) {
    if (getUid() !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    return await invokeFunction(name, input) as Record<string, unknown>;
  }
}

import { isSupabasePreviewEnabled } from '../../backend/supabase/client.ts';
import { createSupabaseRoleTransport } from '../../backend/supabase/roleTransport.ts';
import { getAuth } from '@react-native-firebase/auth';
import type { AdminBootstrap, AdminCategory, AdminCategoryCreate, AdminMenuCreate, AdminMenuItem, AdminOrder, AdminOrderDetails, AdminOrderPage, AdminShop, ShopStatus } from './adminBackend.web';
import type { AdminSnapshot } from './adminBackend.web';
import { invokeNativeCallable } from '../staff/nativeCallable';
import { DEMO_SHOP_ID } from '../../config/shopIds';
import { requireProductionShopId } from '../../config/shopIds';

export function createAdminApi(uid: string) {
  const auth = getAuth();
  const { NativeModules } = require('react-native') as typeof import('react-native');
  const supabase = NativeModules.DesiiStage1Runtime == null && !auth.emulatorConfig && isSupabasePreviewEnabled()
    ? createSupabaseRoleTransport(uid, () => auth.currentUser, requireProductionShopId()) : undefined;
  const shopId = NativeModules.DesiiStage1Runtime != null ? DEMO_SHOP_ID : requireProductionShopId();
  if (auth.currentUser?.uid !== uid) throw new Error('Firebase identity differs from the signed-in session.');
  const call = async <T>(input: Record<string, unknown>): Promise<T> => {
    if (auth.currentUser?.uid !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    if (supabase) return await supabase.admin(input) as T;
    return invokeNativeCallable<T>('adminManage', { shopId, ...input }, () => {
      const user = auth.currentUser;
      return user ? { uid: user.uid, getIdToken: () => user.getIdToken() } : null;
    });
  };
  return {
    subscribe: supabase?.subscribe,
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
    paymentLedger: (afterId: string | null = null) => paymentFunction<{ payments: Array<Record<string, unknown>>; nextCursor: string | null; more: boolean }>('ownerPaymentLedger', { shopId, afterId }),
    reconcilePayment: (intentId: string) => paymentFunction<Record<string, unknown>>('reconcileOwnerPayment', { shopId, intentId }),
    refundPayment: (intentId: string, amountPaise: number, idempotencyKey: string) => paymentFunction<Record<string, unknown>>('requestPaymentRefund', { intentId, amountPaise, idempotencyKey }),
  };
  async function paymentFunction<T>(name: 'ownerPaymentLedger' | 'reconcileOwnerPayment' | 'requestPaymentRefund', input: Record<string, unknown>) {
    if (supabase) return await supabase.payment(name, input) as T;
    return invokeNativeCallable<T>(name, input, () => {
      const user = auth.currentUser;
      return user ? { uid: user.uid, getIdToken: () => user.getIdToken() } : null;
    });
  }
}

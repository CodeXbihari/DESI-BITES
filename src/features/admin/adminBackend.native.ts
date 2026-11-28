import { getAuth } from '@react-native-firebase/auth';
import { DEMO_ADMIN_SHOP_ID, type AdminBootstrap, type AdminCategory, type AdminMenuCreate, type AdminMenuItem, type AdminOrder, type AdminOrderDetails, type AdminOrderPage, type AdminShop, type ShopStatus } from './adminBackend.web';
import type { AdminSnapshot } from './adminBackend.web';
import { invokeNativeCallable } from '../staff/nativeCallable';

export function createAdminApi(uid: string) {
  const auth = getAuth();
  if (auth.currentUser?.uid !== uid) throw new Error('Firebase identity differs from the signed-in session.');
  const call = async <T>(input: Record<string, unknown>): Promise<T> => {
    if (auth.currentUser?.uid !== uid) throw new Error('Your sign-in changed. Sign in again to continue.');
    return invokeNativeCallable<T>('adminManage', { shopId: DEMO_ADMIN_SHOP_ID, ...input }, () => {
      const user = auth.currentUser;
      return user ? { uid: user.uid, getIdToken: () => user.getIdToken() } : null;
    });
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
    shop: (shop: AdminSnapshot<AdminShop>, patch: Partial<Pick<AdminShop, 'acceptsOrders' | 'deliveryEnabled' | 'shopLocation'>>) => call<AdminSnapshot<AdminShop>>({ op: 'shop', expectedUpdatedAt: shop.data.updatedAt, patch }),
    pickupLifecycle: (orderId: string, status: 'collected' | 'cancelled') => call<{ order: AdminSnapshot<AdminOrder>; alreadyApplied: boolean }>({ op: 'pickupLifecycle', orderId, expectedStatus: 'awaiting_collection', status }),
    cancelDelivery: (orderId: string, expectedVersion: number) => call<{ order: AdminSnapshot<AdminOrder>; alreadyApplied: boolean }>({ op: 'deliveryCancel', orderId, expectedVersion }),
  };
}

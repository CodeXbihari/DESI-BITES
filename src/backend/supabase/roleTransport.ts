import { createSupabaseSession, subscribeToShopOrders } from './client.ts';
import { createSupabaseRepositories, unwrap } from './repositories.ts';
import type { FirebaseTokenUser } from './firebaseSession.ts';
import { id, integer, record } from '../validation.ts';

type SessionUser = FirebaseTokenUser & { displayName?: string | null; phoneNumber?: string | null };
const pageSize = 25;

export function createSupabaseRoleTransport(uid: string, getUser: () => SessionUser | null, shopId: string) {
  const { client } = createSupabaseSession(uid, getUser);
  const currentUid = () => getUser()?.uid ?? null;
  const { repository, order, listOrders, request } = createSupabaseRepositories(client, uid, currentUid);
  async function requireRole(role: 'owner' | 'delivery') {
    const member = await repository.membership.get(shopId);
    if (!member?.data.active || member.data.role !== role) throw new Error('Active shop membership is required.');
    return member.data;
  }
  async function shop() {
    const result = await repository.shop.get(shopId);
    if (!result) throw new Error('Configured shop was not found.');
    return result;
  }
  async function scopedOrder(orderId: unknown) {
    const result = await order(id(orderId));
    if (result.data.shopId !== shopId) throw new Error('Order does not belong to this shop.');
    return result;
  }
  function version(value: unknown): number {
    integer(value, 1);
    return value;
  }
  async function payment(action: string, payload: Record<string, unknown>) {
    await requireRole('owner');
    const result = await client.functions.invoke('desii-razorpay', { body: { ...payload, action, shopId } });
    return unwrap(result);
  }
  async function admin(input: Record<string, unknown>) {
    await requireRole('owner');
    switch (input.op) {
      case 'access': return { uid, role: 'owner', shop: await shop() };
      case 'bootstrap': {
        const period = typeof input.period === 'string' ? input.period : 'today';
        const [details, menu, categories, rows] = await Promise.all([
          shop(), repository.menu.ownerList(shopId), repository.menu.categories(shopId),
          request(client.rpc('desii_order_counts', { target_shop: shopId, period })),
        ]);
        return { shop: details, menu, categories, period, counts: rows };
      }
      case 'orders':
      case 'customerOrders': {
        const orders = await listOrders(shopId, { limit: pageSize + 1, ...(input.afterId ? { afterId: id(input.afterId) } : {}) },
          input.op === 'orders' ? { status: typeof input.status === 'string' ? input.status : 'all' } : { customer: id(input.customerUid) });
        return { orders: orders.slice(0, pageSize), more: orders.length > pageSize };
      }
      case 'order': {
        const result = await scopedOrder(input.orderId);
        const history = await repository.orders.history(result.id);
        return { order: result, history: history.filter(item => item.data.statusVersion > Number(input.historyAfter ?? 0)),
          more: false, customer: { uid: result.data.customerUid, displayName: null, phoneNumber: null } };
      }
      case 'status': {
        const orderId = id(input.orderId);
        await scopedOrder(orderId);
        const changed = await request(client.rpc('desii_advance_order', { target_order: orderId,
          expected_version: version(input.expectedVersion), next_status: input.status }));
        return { order: await scopedOrder(orderId), alreadyApplied: changed === false };
      }
      case 'menu': {
        const itemId = id(input.itemId);
        await repository.menu.updateExisting(shopId, itemId, record(input.patch), version(input.expectedRevision));
        const item = (await repository.menu.ownerList(shopId)).find(item => item.id === itemId);
        if (!item) throw new Error('Updated menu item could not be read.');
        return item;
      }
      default: throw new Error('This owner operation has not been cut over to Supabase.');
    }
  }
  async function staff(input: Record<string, unknown>) {
    if (input.op === 'assign') {
      await requireRole('owner');
      const result = await scopedOrder(input.orderId);
      await request(client.rpc('desii_assign_delivery', {
        target_order: result.id, partner: id(input.staffUid), expected_version: result.data.delivery?.statusVersion ?? 0,
      }));
      return scopedOrder(result.id);
    }
    if (input.op === 'team') {
      await requireRole('owner');
      return { members: await request(client.rpc('desii_delivery_team', { target_shop: shopId })) };
    }
    const member = await requireRole('delivery');
    switch (input.op) {
      case 'access':
        return { uid, role: member.role, displayName: member.displayName ?? getUser()?.displayName ?? '', phoneNumber: getUser()?.phoneNumber ?? '' };
      case 'orders': return { orders: await listOrders(shopId, { limit: 100 }, { partner: uid }) };
      case 'status': {
        const orderId = id(input.orderId);
        await scopedOrder(orderId);
        const changed = await request(client.rpc('desii_advance_delivery', { target_order: orderId,
          expected_version: version(input.expectedVersion), next_status: input.status }));
        return { order: await scopedOrder(orderId), alreadyApplied: changed === false };
      }
      default: throw new Error('This staff operation has not been cut over to Supabase.');
    }
  }
  return { currentUid, admin, staff, payment, subscribe: (refresh: () => void) => subscribeToShopOrders(client, shopId, refresh, refresh) };
}

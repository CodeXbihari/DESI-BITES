import { readOrderHistoryPage } from './orderHistory.ts';
import { createSupabaseSession, subscribeToShopOrders } from './client.ts';
import { createSupabaseRepositories, unwrap } from './repositories.ts';
import type { BackendTokenUser } from './sessionUser';
import { id, instant, integer, record, validateShop } from '../validation.ts';
import { validCoordinates, type Coordinates } from '../../features/maps/coordinates.ts';

type SessionUser = BackendTokenUser & { displayName?: string | null; phoneNumber?: string | null };
const pageSize = 25;

export function unwrapPaymentFunctionResponse<T>(result: {
  data: T | null;
  error: { code?: string; message: string; context?: unknown } | null;
}): T | null {
  const context = result.error?.context;
  if (context instanceof Response && context.status === 404) {
    throw Object.assign(new Error(
      'The Razorpay payment service is not deployed for this environment. Payment history, reconciliation, and refunds are unavailable.',
    ), { code: 'payment-service-unavailable' });
  }
  return unwrap(result);
}

export function createSupabaseRoleTransport(uid: string, getUser: () => SessionUser | null, shopId: string) {
  const { client } = createSupabaseSession(uid, getUser);
  const currentUid = () => getUser()?.uid ?? null;
  const { repository, order, listOrders, request, ownerCategories, catalogEntry } = createSupabaseRepositories(client, uid, currentUid);
  async function requireRole(role: 'owner' | 'delivery') {
    const member = await repository.membership.get(shopId);
    if (!member?.data.active || member.data.role !== role) {
      throw Object.assign(new Error('Active shop membership is required.'), { code: 'functions/permission-denied' });
    }
    return member.data;
  }
  async function shop() {
    const [result, zones] = await Promise.all([repository.shop.get(shopId),
      request(client.rpc('desii_shop_delivery_settings', { target_shop: shopId }))]);
    if (!result) throw new Error('Configured shop was not found.');
    const data = { ...result.data, deliveryZones: zones };
    validateShop(data);
    return { ...result, data };
  }
  async function scopedOrder(orderId: unknown) {
    const result = await order(id(orderId));
    if (result.data.shopId !== shopId) throw new Error('Order does not belong to this shop.');
    return result;
  }
  async function deliveryDestinations() {
    const rows: unknown = await request(client.rpc('desii_delivery_destinations', { target_shop: shopId }));
    if (!Array.isArray(rows)) throw new Error('Delivery destinations could not be loaded.');
    const destinations = new Map<string, Coordinates>();
    for (const entry of rows) {
      const { orderId, latitude, longitude } = record(entry);
      if (typeof latitude !== 'number' || typeof longitude !== 'number' || !validCoordinates({ latitude, longitude })) {
        throw new Error('Delivery destination coordinates are invalid.');
      }
      destinations.set(id(orderId), { latitude, longitude });
    }
    return destinations;
  }
  function version(value: unknown): number {
    integer(value, 1);
    return value;
  }
  function timestamp(value: unknown) {
    instant(value);
    const { seconds, nanoseconds } = record(value);
    const fraction = String(nanoseconds).padStart(9, '0').slice(0, 6);
    return new Date(Number(seconds) * 1000).toISOString().replace('.000Z', `.${fraction}Z`);
  }
  async function payment(action: string, payload: Record<string, unknown>) {
    await requireRole('owner');
    const result = await client.functions.invoke('desii-razorpay', { body: { ...payload, action, shopId } });
    return unwrapPaymentFunctionResponse(result);
  }
  async function admin(input: Record<string, unknown>) {
    await requireRole('owner');
    switch (input.op) {
      case 'access': return { uid, role: 'owner', shop: await shop() };
      case 'bootstrap': {
        const period = typeof input.period === 'string' ? input.period : 'today';
        const [details, menu, categories, rows] = await Promise.all([
          shop(), repository.menu.ownerList(shopId), ownerCategories(shopId),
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
        const historyPage = await readOrderHistoryPage(client, result.id, Number(input.historyAfter ?? 0), pageSize, () => {
          if (currentUid() !== uid) throw new Error('Your sign-in changed.');
        });
        return { order: result, ...historyPage, customer: { uid: result.data.customerUid, displayName: null, phoneNumber: null } };
      }
      case 'status': {
        const orderId = id(input.orderId);
        await scopedOrder(orderId);
        const changed = await request(client.rpc('desii_advance_order', { target_order: orderId,
          expected_version: version(input.expectedVersion), next_status: input.status }));
        return { order: await scopedOrder(orderId), alreadyApplied: changed === false };
      }
      case 'menu':
      case 'menuCreate':
      case 'category':
      case 'categoryCreate': {
        const category = input.op === 'category' || input.op === 'categoryCreate';
        const operation = input.op;
        const target = operation === 'menu' ? id(input.itemId) : operation === 'category' ? id(input.categoryId) : null;
        const patch = record(operation === 'menuCreate' ? input.item : operation === 'categoryCreate' ? input.category : input.patch);
        const saved = await request(client.rpc('desii_edit_operator_catalog', {
          target_shop: shopId, operation, target_id: target, patch,
          expected_revision: operation === 'menu' ? version(input.expectedRevision) : null,
          expected_at: operation === 'category' ? timestamp(input.expectedUpdatedAt) : null,
        }));
        return catalogEntry(shopId, id(saved), category);
      }
      case 'shop': {
        await request(client.rpc('desii_edit_shop', {
          target_shop: shopId, expected_at: timestamp(input.expectedUpdatedAt), patch: record(input.patch),
        }));
        return shop();
      }
      case 'pickupLifecycle':
      case 'deliveryCancel': {
        const result = await scopedOrder(input.orderId);
        const changed = await request(client.rpc('desii_close_fulfillment', {
          target_shop: shopId, target_order: result.id,
          result: input.op === 'deliveryCancel' ? 'delivery-cancelled' : input.status,
          expected_version: input.op === 'deliveryCancel' ? version(input.expectedVersion) : null,
        }));
        return { order: await scopedOrder(result.id), alreadyApplied: changed === false };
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
    if (input.op === 'upsertStaff' || input.op === 'staffActive' || input.op === 'removeStaff') {
      await requireRole('owner');
      const partner = input.op === 'upsertStaff'
        ? typeof input.staffEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.staffEmail.trim()) ? input.staffEmail.trim().toLowerCase() : (() => { throw new Error('Enter a valid agent email address.'); })()
        : id(input.staffUid);
      return request(client.rpc('desii_edit_staff', { target_shop: shopId, partner,
        operation: input.op, display_name: input.displayName ?? null, active: input.active ?? null }));
    }
    const member = await requireRole('delivery');
    switch (input.op) {
      case 'access':
        return { uid, role: member.role, displayName: member.displayName ?? getUser()?.displayName ?? '', email: member.email, phoneNumber: getUser()?.phoneNumber ?? null,
          // Delivery users may read the public shop row, but the zones/settings
          // RPC is intentionally owner-only. Do not route agent access through it.
          shopLocation: (await repository.shop.get(shopId))?.data.shopLocation };
      case 'orders': {
        const [orders, destinations] = await Promise.all([listOrders(shopId, { limit: 100 }, { partner: uid }), deliveryDestinations()]);
        return { orders: orders.map(order => ({ ...order, destination: destinations.get(order.id) })) };
      }
      case 'status': {
        const orderId = id(input.orderId);
        const current = await scopedOrder(orderId);
        if (input.status === 'delivered' && current.data.payment.method === 'cash_on_delivery') {
          if (input.cashReceived !== true) throw Object.assign(new Error('Confirm cash collection before completing this COD delivery.'), { code: 'functions/failed-precondition' });
          const changed = await request(client.rpc('desii_deliver_cod_order', { target_order: orderId,
            expected_version: version(input.expectedVersion), cash_received: true }));
          const [result, destinations] = await Promise.all([scopedOrder(orderId), deliveryDestinations()]);
          return { order: { ...result, destination: destinations.get(orderId) }, alreadyApplied: changed === false };
        }
        const changed = await request(client.rpc('desii_advance_delivery', { target_order: orderId,
          expected_version: version(input.expectedVersion), next_status: input.status }));
        const [result, destinations] = await Promise.all([scopedOrder(orderId), deliveryDestinations()]);
        return { order: { ...result, destination: destinations.get(orderId) }, alreadyApplied: changed === false };
      }
      default: throw new Error('This staff operation has not been cut over to Supabase.');
    }
  }
  return { currentUid, admin, staff, payment, subscribe: (refresh: () => void) => subscribeToShopOrders(client, shopId, refresh, refresh) };
}

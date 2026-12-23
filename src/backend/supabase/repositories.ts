import { readOrderHistoryPage } from './orderHistory.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Page, Repositories } from '../repositories';
import type { CustomerAddress, CustomerProfile, Entity, Instant, MenuCategory, Order, OrderStatusHistory, Shop, ShopMembership } from '../types';
import { id, integer, record, validateAddress, validateAddressDocument, validateCategory, validateHistory, validateMembershipAuthorization, validateOrder, validateOwnerMenuPatch, validateProfile, validateProfileDocument, validateShop } from '../validation.ts';
import { menuEntity } from '../firestore/mappers.ts';

type Row = Record<string, unknown>;
type Result<T> = { data: T | null; error: { code?: string; message: string } | null };
export function unwrap<T>(result: Result<T>): T | null {
  if (result.error) throw Object.assign(new Error(result.error.message), { code: result.error.code });
  return result.data;
}

export { postgresInstant } from './postgresInstant.ts';
import { postgresInstant } from './postgresInstant.ts';

function audit(row: Row) {
  return { createdAt: postgresInstant(row.created_at), updatedAt: postgresInstant(row.updated_at) };
}

function entity<T>(key: unknown, data: unknown, validate: (value: unknown) => void): Entity<T> {
  validate(data);
  return { id: id(key), data: data as T };
}

function toMenu(row: Row) {
  return menuEntity(id(row.id), { name: row.name, categoryId: row.category_id, pricePaise: row.price_paise, currency: 'INR',
    imageAssetKey: row.image_asset_key, description: row.description, availabilityNote: row.availability_note,
    isVeg: row.is_veg, available: row.available, published: row.published, sortOrder: row.sort_order, revision: row.revision, ...audit(row) });
}

function toCategory(row: Row) {
  return entity<MenuCategory>(row.id, { name: row.name, sortOrder: row.sort_order,
    isActive: row.is_active, imageAssetKey: row.image_asset_key, ...audit(row) }, validateCategory);
}

const orderProjection = '*,order_items(*),delivery_assignments(*)';

function toOrder(row: Row) {
  const assignment = Array.isArray(row.delivery_assignments) ? row.delivery_assignments[0] : row.delivery_assignments;
  if (!Array.isArray(row.order_items)) throw new Error('Order items are missing.');
  if (row.payment_method !== undefined && !['razorpay', 'cash_on_delivery'].includes(row.payment_method as string)) {
    throw new Error('Order payment method is invalid.');
  }
  // COD is an independently staged schema change. In a Razorpay-only schema
  // the column does not exist, so omit the optional method instead of making
  // an otherwise valid paid order unreadable.
  const payment = { status: row.payment_status,
    ...(row.payment_method !== undefined ? { method: row.payment_method } : {}),
    ...(row.cash_collected_at ? { cashCollectedAt: postgresInstant(row.cash_collected_at) } : {}) };
  const lines = row.order_items.map(record).sort((a,b) => Number(a.position) - Number(b.position));
  return entity<Order>(row.id, {
    ...(typeof row.daily_order_number === 'number' ? { dailyOrderNumber: row.daily_order_number } : {}),
    shopId: row.shop_id, customerUid: row.customer_uid, fulfillment: row.fulfillment, status: row.status,
    currency: 'INR', statusVersion: row.status_version, payment,
    subtotalPaise: row.subtotal_paise, discountPaise: row.discount_paise, deliveryFeePaise: row.delivery_fee_paise,
    totalPaise: row.total_paise, addressSnapshot: row.address_snapshot,
    ...(row.estimated_pickup_at ? { estimatedPickupAt: postgresInstant(row.estimated_pickup_at) } : {}),
    ...(row.pickup_status ? { pickupStatus: row.pickup_status } : {}),
    ...(assignment ? { delivery: { partnerUid: assignment.partner_uid, status: assignment.status, statusVersion: assignment.status_version } } : {}),
    items: lines.map(line => ({ menuItemId: line.menu_item_id, nameSnapshot: line.name_snapshot,
      imageAssetKey: line.image_asset_key, unitPricePaise: line.unit_price_paise, quantity: line.quantity,
      lineTotalPaise: line.line_total_paise, menuRevision: line.menu_revision })), ...audit(row),
  }, validateOrder);
}

export function createSupabaseRepositories(client: SupabaseClient, uid: string, currentUid: () => string | null) {
  id(uid);
  function assertIdentity() {
    if (currentUid() !== uid) throw new Error('Supabase identity changed.');
  }
  async function request<T>(work: PromiseLike<Result<T>>): Promise<T | null> {
    assertIdentity();
    const result = await work;
    assertIdentity();
    return unwrap(result);
  }
  async function listOrders(shopId: string, page: Page | undefined, filters: { customer?: string; partner?: string; status?: string } = {}) {
    const shop = id(shopId);
    const limit = page?.limit ?? 20;
    integer(limit, 1);
    const { customer, partner, status } = filters;
    let query = client.from('orders').select(partner ? '*,order_items(*),delivery_assignments!inner(*)' : orderProjection).eq('shop_id', shop);
    if (customer) query = query.eq('customer_uid', id(customer));
    if (partner) query = query.eq('delivery_assignments.partner_uid', id(partner));
    if (status && status !== 'all') query = query.eq('status', status);
    if (page?.afterId) {
      let cursorQuery = client.from('orders').select('id,created_at').eq('shop_id', shop).eq('id', id(page.afterId));
      if (customer) cursorQuery = cursorQuery.eq('customer_uid', customer);
      const cursor = await request<Row>(cursorQuery.maybeSingle());
      if (!cursor || typeof cursor.created_at !== 'string') throw new Error('Order cursor is unavailable.');
      const cursorTime = new Date(cursor.created_at);
      if (!Number.isFinite(cursorTime.valueOf()) || !/^[0-9T:.+Z-]+$/.test(cursor.created_at)) throw new Error('Invalid order cursor.');
      query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${id(cursor.id)})`);
    }
    return (await request(query.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(Math.min(100, limit))) ?? []).map(toOrder);
  }
  const repository: Repositories = {
    kind: 'production',
    shop: { async get(shopId) {
      const row = await request<Row>(client.from('shops').select('*').eq('id', id(shopId)).maybeSingle());
      return row && entity<Shop>(row.id, { name: row.name, currency: row.currency, timezone: row.timezone,
        acceptsOrders: row.accepts_orders, deliveryEnabled: row.delivery_enabled, menuVersion: row.menu_version,
        ...(typeof row.cash_on_delivery_enabled === 'boolean' ? { cashOnDeliveryEnabled: row.cash_on_delivery_enabled } : {}),
        ...(row.delivery_radius_meters != null ? { deliveryRadiusMeters: row.delivery_radius_meters } : {}),
        fulfillmentOptions: row.fulfillment_options, shopLocation: row.latitude === null ? null
          : { latitude: row.latitude, longitude: row.longitude }, ...audit(row) }, validateShop);
    } },
    menu: {
      async list(shopId, categoryId) {
        // Keep the customer catalog response limited to fields used by the
        // validated menu mapper; these rows are fetched during login startup.
        let query = client.from('menu_items').select('id,name,category_id,price_paise,image_asset_key,description,availability_note,is_veg,available,published,sort_order,revision,created_at,updated_at').eq('shop_id', id(shopId)).eq('published', true);
        if (categoryId) query = query.eq('category_id', id(categoryId));
        return (await request(query.order('sort_order').order('id').limit(1000)) ?? []).map(toMenu);
      },
      async categories(shopId) {
        const rows = await request(client.from('menu_categories').select('id,name,sort_order,is_active,image_asset_key,created_at,updated_at').eq('shop_id', id(shopId)).eq('is_active', true).order('sort_order').order('id').limit(100));
        return (rows ?? []).map(toCategory);
      },
      async ownerList(shopId) {
        const member = await repository.membership.get(shopId);
        if (member?.data.role !== 'owner' || !member.data.active) throw new Error('Active owner access required.');
        return (await request(client.from('menu_items').select('*').eq('shop_id', id(shopId)).order('sort_order').order('id').limit(1000)) ?? []).map(toMenu);
      },
      async updateExisting(shopId, itemId, patch, expectedRevision) {
        const value = validateOwnerMenuPatch(patch); integer(expectedRevision, 1);
        await request(client.rpc('desii_update_menu_item', { target_shop: id(shopId), item_id: id(itemId), expected_revision: expectedRevision,
          new_available: value.available ?? null, new_price_paise: value.pricePaise ?? null }));
      },
    },
    profile: {
      async get() {
        const row = await request<Row>(client.from('customer_profiles').select('*').eq('uid', uid).maybeSingle());
        return row && entity<CustomerProfile>(row.uid, { displayName: row.display_name, defaultAddressId: row.default_address_id, ...audit(row) }, validateProfileDocument);
      },
      async save(input) {
        const value = validateProfile(input);
        await request(client.rpc('desii_save_profile', { new_display_name: value.displayName, new_default_address_id: value.defaultAddressId }));
      },
    },
    addresses: {
      async list() {
        const rows = await request(client.from('customer_addresses').select('*').eq('uid', uid).order('id').limit(100));
        return (rows ?? []).map(row => entity<CustomerAddress>(row.id, { label: row.label, addressLine: row.address_line, area: row.area,
          city: row.city, pincode: row.pincode ?? '', deliveryInstructions: row.delivery_instructions,
          phoneNumber: row.phone_number ?? undefined, latitude: row.latitude ?? null, longitude: row.longitude ?? null,
          ...audit(row) }, validateAddressDocument));
      },
      async save(addressId, input) {
        const value = validateAddress(input, false);
        await request(client.rpc('desii_save_address', { address_id: id(addressId), address_label: value.label, line: value.addressLine,
          address_area: value.area, address_city: value.city, postal_code: value.pincode, instructions: value.deliveryInstructions,
          contact_phone: value.phoneNumber, address_latitude: value.latitude ?? null, address_longitude: value.longitude ?? null }));
      },
      async remove(addressId) {
        await request(client.from('customer_addresses').delete().eq('uid', uid).eq('id', id(addressId)));
      },
    },
    membership: { async get(shopId) {
      const row = await request<Row>(client.from('shop_members').select('*').eq('shop_id', id(shopId)).eq('uid', uid).maybeSingle());
      return row && entity<ShopMembership>(row.uid, { role: row.role, active: row.active, grantedBy: row.granted_by,
        grantedAt: postgresInstant(row.granted_at) }, validateMembershipAuthorization);
    } },
    orders: {
      mine: (shop, page) => listOrders(shop, page, { customer: uid }),
      forShop: async (shop, page) => {
        const member = await repository.membership.get(shop);
        if (member?.data.role !== 'owner' || !member.data.active) throw new Error('Active owner access required.');
        return listOrders(shop, page);
      },
      async history(orderId) {
        const history: Array<Entity<OrderStatusHistory>> = [];
        let afterVersion = 0;
        while (true) {
          const page = await readOrderHistoryPage(client, orderId, afterVersion, 100, assertIdentity);
          history.push(...page.history);
          if (!page.more) return history;
          const next = page.history.at(-1)?.data.statusVersion;
          if (next === undefined || next <= afterVersion) throw new Error('Order history cursor did not advance.');
          afterVersion = next;
        }
      },
    },
  };
  async function order(orderId: string) {
    const row = await request<Row>(client.from('orders').select(orderProjection).eq('id', id(orderId)).maybeSingle());
    if (!row) throw new Error('Order is not available.');
    return toOrder(row);
  }
  async function ownerCategories(shopId: string) {
    return (await request(client.from('menu_categories').select('*').eq('shop_id', id(shopId))
      .order('sort_order').order('id').limit(1000)) ?? []).map(toCategory);
  }
  async function catalogEntry(shopId: string, entryId: string, category: boolean) {
    const table = category ? 'menu_categories' : 'menu_items';
    const row = await request<Row>(client.from(table).select('*').eq('shop_id', id(shopId)).eq('id', id(entryId)).single());
    if (!row) throw new Error('Saved catalog entry could not be read.');
    return category ? toCategory(row) : toMenu(row);
  }
  return { repository, order, listOrders, request, ownerCategories, catalogEntry };
}

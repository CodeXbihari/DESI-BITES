import { createSupabaseSession, subscribeToShopOrders } from '../backend/supabase/client';
import type { BackendTokenUser } from '../backend/supabase/sessionUser';
import { createSupabaseRepositories, postgresInstant, unwrap } from '../backend/supabase/repositories';
import { id, record } from '../backend/validation';
import { createCustomerOrderApi } from './customerOrders';
import type { CustomerBackend } from './customerBackend';
import { loadCustomerMenu } from './customerMenu';
import { Asset } from 'expo-asset';
import { MENU_IMAGES } from '../data/menuImages';

export async function createSupabaseCustomerBackend(
  uid: string, currentUser: () => BackendTokenUser | null, shopId: string,
): Promise<CustomerBackend> {
  const { client } = createSupabaseSession(uid, currentUser);
  const getUid = () => currentUser()?.uid ?? null;
  const { repository, order, request } = createSupabaseRepositories(client, uid, getUid);
  const resolveImage = (key: string) => {
    if (!Object.hasOwn(MENU_IMAGES, key)) throw new Error(`Unknown bundled menu image: ${key}`);
    return Asset.fromModule(MENU_IMAGES[key]).uri;
  };
  // These independent public catalog reads share the startup latency. Previously
  // the shop read completed before the menu provider began its two queries.
  const initialMenu = loadCustomerMenu(repository, shopId, resolveImage);
  // The shop request may reject first; attach a handler immediately while
  // preserving the original rejection for the menu provider to report/retry.
  void initialMenu.catch(() => {});
  const shop = await repository.shop.get(shopId);
  if (!shop) throw new Error('The configured shop could not be loaded from Supabase.');
  const orders = createCustomerOrderApi(uid, getUid, repository, async (name, input) => {
    const data = record(input);
    if (name === 'createCustomerQuote') {
      if (data.shopId !== shopId || data.couponCode) throw new Error('This quote does not match the configured shop or pricing policy.');
      const estimate = data.estimatedPickupAt ? record(data.estimatedPickupAt) : undefined;
      const destination = data.fulfillment === 'delivery' && data.deliveryDestination ? record(data.deliveryDestination) : undefined;
      const quote = record(await request(destination ? client.rpc('desii_create_quote_with_destination', {
        target_shop: shopId, requested_items: data.items, address_id: data.addressId,
        destination_latitude: destination.latitude, destination_longitude: destination.longitude,
      }) : client.rpc('desii_create_quote', {
        target_shop: shopId, requested_items: data.items, fulfillment: data.fulfillment,
        address_id: data.addressId ?? null, pickup_at: estimate
          ? new Date(Number(estimate.seconds) * 1000 + Number(estimate.nanoseconds) / 1e6).toISOString()
          : null,
      })));
      return { ...quote, expiresAt: postgresInstant(quote.expiresAt),
        ...(quote.estimatedPickupAt ? { estimatedPickupAt: postgresInstant(quote.estimatedPickupAt) } : {}) };
    }
    if (name === 'confirmCustomerOrder') {
      try {
        const response = await request(client.rpc('desii_confirm_paid_order', {
          target_quote: id(data.quoteId), submission_key: id(data.submissionKey),
        }));
        return order(id(response));
      } catch (error) {
        // Preserve the existing checkout recovery distinction. Unknown or
        // transport errors stay ambiguous to protect against duplicate retries.
        const code = (error as { code?: string }).code;
        if (code === '23514' || code === '42501' || code === '22023') {
          throw Object.assign(error as Error, { code: code === '42501' ? 'functions/permission-denied' : 'functions/failed-precondition' });
        }
        throw error;
      }
    }
    if (name === 'confirmCustomerCodOrder') {
      try {
        const response = await request(client.rpc('desii_confirm_cod_order', {
          target_quote: id(data.quoteId), submission_key: id(data.submissionKey),
        }));
        return order(id(response));
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === '23514' || code === '42501' || code === '22023') {
          throw Object.assign(error as Error, { code: code === '42501' ? 'functions/permission-denied' : 'functions/failed-precondition' });
        }
        throw error;
      }
    }
    if (name === 'getCustomerOrder') return order(id(data.orderId));
    const response = await client.functions.invoke('desii-razorpay', { body: { action: name, ...data } });
    const errorContext = (response.error as { context?: unknown } | null)?.context;
    if (errorContext instanceof Response) {
      const failure = await errorContext.json().catch(() => null);
      if (typeof failure?.message === 'string' && failure.message.length <= 200) {
        throw new Error(failure.message);
      }
    }
    return unwrap(response);
  }, quoteId => `supabase_order_${id(quoteId)}`, shopId, shop.data.cashOnDeliveryEnabled === true);

  return { repository, account: { repository, getUid }, orders, shopId, shop, initialMenu,
    subscribeToOrders: onChange => subscribeToShopOrders(client, shopId, onChange, onChange) };
}

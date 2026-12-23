import type { AddressInput, OwnerMenuPatch, ProfileInput } from './types';

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object.');
  return value as Record<string, unknown>;
}
export function exact(value: unknown, keys: readonly string[]): Record<string, unknown> {
  const d = record(value);
  if (Object.keys(d).length !== keys.length || keys.some(k => !Object.hasOwn(d, k))) throw new Error('Unexpected or missing contract fields.');
  return d;
}
export function id(value: unknown): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 128 || /[^A-Za-z0-9_-]/.test(value)) throw new Error('Invalid document ID.');
  return value;
}
export function text(value: unknown, min: number, max: number): asserts value is string {
  if (typeof value !== 'string' || value.length < min || value.length > max || (min > 0 && !value.trim())) throw new Error('Invalid text field.');
}
export function integer(value: unknown, minimum = 0): asserts value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) throw new Error('Invalid integer field.');
}
export function instant(value: unknown): void {
  const t = record(value);
  integer(t.seconds); integer(t.nanoseconds);
  if ((t.nanoseconds as number) >= 1e9) throw new Error('Invalid timestamp.');
}
export function validateProfile(value: unknown): ProfileInput {
  const d = exact(value, ['displayName', 'defaultAddressId']);
  text(d.displayName, 0, 80);
  if (d.defaultAddressId !== null) id(d.defaultAddressId);
  return { displayName: d.displayName, defaultAddressId: d.defaultAddressId as string | null };
}
export function validateAddress(value: unknown, requirePhoneNumber = true): AddressInput {
  const d = record(value);
  const required = ['label', 'addressLine', 'area', 'city', 'pincode', 'deliveryInstructions'];
  const allowed = [...required, 'phoneNumber', 'latitude', 'longitude'];
  if (Object.keys(d).some(key => !allowed.includes(key)) || required.some(key => !Object.hasOwn(d, key))) {
    throw new Error('Unexpected or missing address fields.');
  }
  if (typeof d.label !== 'string' || !['Home', 'Work', 'Other'].includes(d.label)) throw new Error('Invalid address label.');
  text(d.addressLine, requirePhoneNumber ? 1 : 0, 400); text(d.area, requirePhoneNumber ? 1 : 0, 120);
  text(d.city, requirePhoneNumber ? 1 : 0, 120); text(d.deliveryInstructions, 0, 500);
  if (typeof d.pincode !== 'string' || (d.pincode !== '' && !/^[1-9][0-9]{5}$/.test(d.pincode))
    || (requirePhoneNumber && !/^[1-9][0-9]{5}$/.test(d.pincode))) throw new Error('Enter a valid six-digit PIN code.');
  const phoneNumber = typeof d.phoneNumber === 'string' ? d.phoneNumber : '';
  if ((requirePhoneNumber || phoneNumber) && !/^\+[1-9][0-9]{7,14}$/.test(phoneNumber)) throw new Error('Enter a valid phone number with country code.');
  if (d.latitude !== undefined && d.latitude !== null && (typeof d.latitude !== 'number' || !Number.isFinite(d.latitude) || d.latitude < -90 || d.latitude > 90)) throw new Error('Invalid address latitude.');
  if (d.longitude !== undefined && d.longitude !== null && (typeof d.longitude !== 'number' || !Number.isFinite(d.longitude) || d.longitude < -180 || d.longitude > 180)) throw new Error('Invalid address longitude.');
  if ((d.latitude == null) !== (d.longitude == null)) throw new Error('Address coordinates must include both latitude and longitude.');
  return { label: d.label as AddressInput['label'], addressLine: d.addressLine, area: d.area, city: d.city,
    pincode: d.pincode, deliveryInstructions: d.deliveryInstructions, phoneNumber,
    latitude: d.latitude as number | null | undefined, longitude: d.longitude as number | null | undefined };
}
export function validateOwnerMenuPatch(value: unknown): OwnerMenuPatch {
  const d = record(value), keys = Object.keys(d);
  if (!keys.length || keys.some(k => !['pricePaise', 'available'].includes(k))) throw new Error('Protected catalog fields cannot be changed.');
  if (Object.hasOwn(d, 'pricePaise')) integer(d.pricePaise, 1);
  if (Object.hasOwn(d, 'available') && typeof d.available !== 'boolean') throw new Error('Invalid availability.');
  return { ...d } as OwnerMenuPatch;
}

const auditKeys = ['createdAt', 'updatedAt'];
function audit(d: Record<string, unknown>): void { instant(d.createdAt); instant(d.updatedAt); }
export function validateShop(value: unknown): void {
  const raw = record(value);
  const d = exact(raw, ['name', ...(Object.hasOwn(raw, 'contactEmail') ? ['contactEmail'] : []), 'currency', 'timezone', 'acceptsOrders', 'deliveryEnabled', ...(Object.hasOwn(raw, 'cashOnDeliveryEnabled') ? ['cashOnDeliveryEnabled'] : []), 'fulfillmentOptions', 'menuVersion', ...(Object.hasOwn(raw, 'shopLocation') ? ['shopLocation'] : []), ...(Object.hasOwn(raw, 'deliveryZones') ? ['deliveryZones'] : []), ...(Object.hasOwn(raw, 'deliveryRadiusMeters') ? ['deliveryRadiusMeters'] : []), ...auditKeys]);
  text(d.name, 1, 200); if (d.contactEmail !== undefined) text(d.contactEmail, 1, 254); audit(d); integer(d.menuVersion, 1);
  if (d.currency !== 'INR' || d.timezone !== 'Asia/Kolkata' || typeof d.acceptsOrders !== 'boolean' || typeof d.deliveryEnabled !== 'boolean'
    || d.cashOnDeliveryEnabled !== undefined && typeof d.cashOnDeliveryEnabled !== 'boolean'
    || !Array.isArray(d.fulfillmentOptions) || !d.fulfillmentOptions.length
    || new Set(d.fulfillmentOptions).size !== d.fulfillmentOptions.length
    || d.fulfillmentOptions.some(x => x !== 'pickup' && x !== 'delivery')) throw new Error('Invalid shop document.');
  if (d.shopLocation !== undefined && d.shopLocation !== null) {
    const point = exact(d.shopLocation, ['latitude', 'longitude']);
    if (typeof point.latitude !== 'number' || !Number.isFinite(point.latitude) || point.latitude < -90 || point.latitude > 90
      || typeof point.longitude !== 'number' || !Number.isFinite(point.longitude) || point.longitude < -180 || point.longitude > 180) throw new Error('Invalid shop location.');
  }
  if (d.deliveryZones !== undefined) validateDeliveryZones(d.deliveryZones);
  if (d.deliveryRadiusMeters !== undefined) integer(d.deliveryRadiusMeters, 1);
}
export function validateDeliveryZones(value: unknown): void {
  if (!Array.isArray(value) || value.length > 200) throw new Error('Invalid delivery zones.');
  const ids = new Set<string>(), assignedPincodes = new Set<string>();
  for (const raw of value) {
    const zone = exact(raw, ['id', 'name', 'pincodes', 'feePaise', 'freeDeliveryThresholdPaise', 'minimumOrderPaise', 'isActive']);
    const zoneId = id(zone.id); text(zone.name, 1, 120);
    if (ids.has(zoneId)) throw new Error('Duplicate delivery zone ID.'); ids.add(zoneId);
    if (!Array.isArray(zone.pincodes) || !zone.pincodes.length || zone.pincodes.length > 500) throw new Error('Every delivery zone needs one or more service pincodes.');
    const local = new Set<string>();
    for (const pincode of zone.pincodes) {
      if (typeof pincode !== 'string' || !/^[1-9][0-9]{5}$/.test(pincode) || local.has(pincode)) throw new Error('Invalid or duplicate service pincode.');
      local.add(pincode);
      if (zone.isActive === true) { if (assignedPincodes.has(pincode)) throw new Error('Active delivery zones cannot overlap.'); assignedPincodes.add(pincode); }
    }
    integer(zone.feePaise);
    for (const key of ['freeDeliveryThresholdPaise', 'minimumOrderPaise']) {
      if (zone[key] !== null) integer(zone[key]);
    }
    if (typeof zone.isActive !== 'boolean') throw new Error('Invalid delivery zone state.');
  }
}
export function validateCategory(value: unknown): void {
  const d = exact(value, ['name', 'sortOrder', 'isActive', 'imageAssetKey', ...auditKeys]);
  text(d.name, 1, 200); text(d.imageAssetKey, 1, 300); integer(d.sortOrder); audit(d);
  if (typeof d.isActive !== 'boolean') throw new Error('Invalid category document.');
}
export function validateProfileDocument(value: unknown): void {
  const d = exact(value, ['displayName', 'defaultAddressId', ...auditKeys]);
  validateProfile({ displayName: d.displayName, defaultAddressId: d.defaultAddressId }); audit(d);
}
export function validateAddressDocument(value: unknown): void {
  const raw = record(value);
  const allowed = ['label', 'addressLine', 'area', 'city', 'pincode', 'deliveryInstructions', 'phoneNumber', 'latitude', 'longitude', ...auditKeys];
  if (Object.keys(raw).some(key => !allowed.includes(key)) || [...allowed].filter(key => auditKeys.includes(key)).some(key => !Object.hasOwn(raw, key))) throw new Error('Invalid address document.');
  const d = raw;
  const { createdAt: _created, updatedAt: _updated, ...address } = d;
  validateAddress(address, false); audit(d);
}
export function validateMembership(value: unknown): void {
  const raw = record(value);
  const deliveryKeys = ['role', 'active', 'grantedBy', 'grantedAt', 'displayName'];
  if (raw.role === 'delivery' && Object.hasOwn(raw, 'phoneNumber')) deliveryKeys.push('phoneNumber');
  if (raw.role === 'delivery' && Object.hasOwn(raw, 'email')) deliveryKeys.push('email');
  const d = exact(raw, raw.role === 'delivery' ? deliveryKeys : ['role', 'active', 'grantedBy', 'grantedAt']);
  id(d.grantedBy); instant(d.grantedAt);
  if (typeof d.active !== 'boolean') throw new Error('Invalid membership document.');
  if (d.role === 'owner') return;
  if (d.role !== 'delivery') throw new Error('Invalid membership document.');
  text(d.displayName, 2, 80);
  if (d.phoneNumber !== undefined) text(d.phoneNumber, 8, 20);
  if (d.email !== undefined && (typeof d.email !== 'string' || d.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email))) throw new Error('Invalid membership document.');
  if (!d.email && !d.phoneNumber) throw new Error('Delivery member must have a verified contact identifier.');
}
/** Validate the RLS-visible authorization row. Delivery contact details live
 * in a private table and must not be fetched or required for role routing. */
export function validateMembershipAuthorization(value: unknown): void {
  const d = exact(value, ['role', 'active', 'grantedBy', 'grantedAt']);
  if (d.role !== 'owner' && d.role !== 'delivery') throw new Error('Invalid membership role.');
  if (typeof d.active !== 'boolean') throw new Error('Invalid membership state.');
  id(d.grantedBy);
  instant(d.grantedAt);
}

const statuses = ['placed', 'accepted', 'rejected', 'preparing', 'packed', 'food_ready', 'completed', 'cancelled'];
export function validateOrderStatus(value: unknown): void {
  if (typeof value !== 'string' || !statuses.includes(value)) throw new Error('Unsupported order status.');
}
export function validateOrder(value: unknown): void {
  const raw = record(value);
  const baseKeys = ['shopId', 'customerUid', 'items', 'currency', 'subtotalPaise', 'discountPaise', 'deliveryFeePaise', 'totalPaise', 'status', 'statusVersion', 'payment', 'fulfillment', 'addressSnapshot', 'createdAt', 'updatedAt'];
  const optional = ['delivery', 'estimatedPickupAt', 'pickupStatus', 'dailyOrderNumber'];
  if (Object.keys(raw).some(key => ![...baseKeys, ...optional].includes(key))) throw new Error('Unexpected order field.');
  const allowed = [...baseKeys, ...optional.filter(key => Object.hasOwn(raw, key))];
  const d = exact(raw, allowed);
  id(d.shopId); id(d.customerUid); validateOrderStatus(d.status);
  if (d.dailyOrderNumber !== undefined) integer(d.dailyOrderNumber, 1);
  const rawPayment = record(d.payment);
  const payment = exact(d.payment, ['status', ...(Object.hasOwn(rawPayment, 'method') ? ['method'] : []),
    ...(Object.hasOwn(rawPayment, 'cashCollectedAt') ? ['cashCollectedAt'] : [])]);
  if (!['unpaid', 'pending', 'paid', 'failed', 'refunded'].includes(payment.status as string)) throw new Error('Invalid payment state.');
  if (payment.method !== undefined && !['razorpay', 'cash_on_delivery'].includes(payment.method as string)) throw new Error('Invalid payment method.');
  if (payment.cashCollectedAt !== undefined) instant(payment.cashCollectedAt);
  if (payment.method !== 'cash_on_delivery' && payment.cashCollectedAt !== undefined) throw new Error('Cash collection timestamp requires a COD order.');
  if (payment.method === 'cash_on_delivery'
    && (d.fulfillment !== 'delivery'
      || !(['unpaid', 'paid'].includes(payment.status as string))
      || (payment.status === 'paid') !== (payment.cashCollectedAt !== undefined))) {
    throw new Error('Invalid cash on delivery payment state.');
  }
  if (d.currency !== 'INR') throw new Error('Unsupported currency.');
  for (const k of ['subtotalPaise', 'discountPaise', 'deliveryFeePaise', 'totalPaise']) integer(d[k]);
  integer(d.statusVersion, 1); instant(d.createdAt); instant(d.updatedAt);
  if (d.delivery !== undefined && d.delivery !== null) {
    const delivery = exact(d.delivery, ['partnerUid', 'status', 'statusVersion']);
    id(delivery.partnerUid); integer(delivery.statusVersion, 1);
    if (!['assigned', 'accepted', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled'].includes(delivery.status as string)) throw new Error('Invalid delivery status.');
    if (d.fulfillment !== 'delivery') throw new Error('Pickup orders cannot have delivery assignments.');
  }
  if (d.fulfillment === 'pickup') {
    if (d.delivery !== undefined && d.delivery !== null) throw new Error('Pickup cannot have a delivery assignment.');
    if (d.estimatedPickupAt !== undefined) instant(d.estimatedPickupAt);
    if (d.pickupStatus !== undefined && !['awaiting_collection', 'collected', 'cancelled'].includes(d.pickupStatus as string)) throw new Error('Invalid pickup state.');
    if (d.addressSnapshot !== null || d.deliveryFeePaise !== 0) throw new Error('Pickup cannot include delivery details or fees.');
  } else if (d.fulfillment === 'delivery') {
    if (d.estimatedPickupAt !== undefined || d.pickupStatus !== undefined) throw new Error('Delivery cannot have pickup fields.');
    validateAddress(d.addressSnapshot, false);
  }
  else throw new Error('Unsupported fulfillment.');
  if (!Array.isArray(d.items) || !d.items.length || d.items.length > 100) throw new Error('Invalid order items.');
  const seen = new Set<string>(); let subtotal = 0;
  for (const item of d.items) {
    const line = exact(item, ['menuItemId', 'nameSnapshot', 'imageAssetKey', 'unitPricePaise', 'quantity', 'lineTotalPaise', 'menuRevision']);
    const itemId = id(line.menuItemId);
    if (seen.has(itemId)) throw new Error('Duplicate order item.');
    seen.add(itemId); text(line.nameSnapshot, 1, 200); text(line.imageAssetKey, 1, 300);
    for (const k of ['unitPricePaise', 'quantity', 'menuRevision']) integer(line[k], 1);
    integer(line.lineTotalPaise);
    if (line.lineTotalPaise !== (line.unitPricePaise as number) * (line.quantity as number)) throw new Error('Invalid line total.');
    subtotal += line.lineTotalPaise;
  }
  integer(subtotal);
  if (subtotal !== d.subtotalPaise || (d.discountPaise as number) > subtotal
    || d.totalPaise !== subtotal - (d.discountPaise as number) + (d.deliveryFeePaise as number)) throw new Error('Invalid order totals.');
}

export function validateHistory(value: unknown): void {
  const d = exact(value, ['fromStatus', 'toStatus', 'actorUid', 'actorRole', 'statusVersion', 'createdAt']);
  if (d.fromStatus !== null) validateOrderStatus(d.fromStatus);
  validateOrderStatus(d.toStatus); id(d.actorUid); integer(d.statusVersion, 1); instant(d.createdAt);
  if (typeof d.actorRole !== 'string' || !['customer', 'owner', 'delivery', 'system'].includes(d.actorRole)) throw new Error('Invalid actor role.');
}

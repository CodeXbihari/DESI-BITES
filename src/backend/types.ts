// Domain values never depend on a platform Firebase SDK.
export interface Instant { seconds: number; nanoseconds: number }
export interface AuditFields { createdAt: Instant; updatedAt: Instant }
export interface Entity<T> { id: string; data: T }
export type Fulfillment = 'pickup' | 'delivery';
export type OrderStatus = 'placed' | 'accepted' | 'rejected' | 'preparing' | 'packed' | 'food_ready' | 'completed' | 'cancelled';
export type DeliveryStatus = 'assigned' | 'accepted' | 'picked_up' | 'out_for_delivery' | 'delivered' | 'cancelled';
export type PickupStatus = 'awaiting_collection' | 'collected' | 'cancelled';
export type PaymentMethod = 'razorpay' | 'cash_on_delivery';
export interface GeoLocation { latitude: number; longitude: number }

export interface Shop extends AuditFields {
  name: string;
  contactEmail?: string;
  currency: 'INR';
  timezone: 'Asia/Kolkata';
  acceptsOrders: boolean;
  deliveryEnabled: boolean;
  cashOnDeliveryEnabled?: boolean;
  deliveryRadiusMeters?: number;
  shopLocation?: GeoLocation | null;
  fulfillmentOptions: Fulfillment[];
  menuVersion: number;
  deliveryZones?: DeliveryZone[];
}
export interface DeliveryZone {
  id: string;
  name: string;
  pincodes: string[];
  feePaise: number;
  freeDeliveryThresholdPaise: number | null;
  minimumOrderPaise: number | null;
  isActive: boolean;
}
export interface MenuCategory extends AuditFields {
  name: string;
  sortOrder: number;
  isActive: boolean;
  imageAssetKey: string;
}
export interface MenuItem extends AuditFields {
  name: string;
  categoryId: string;
  pricePaise: number;
  currency: 'INR';
  imageAssetKey: string;
  description: string;
  availabilityNote: string;
  isVeg: boolean;
  available: boolean;
  published: boolean;
  sortOrder: number;
  revision: number;
}
export interface CustomerProfile extends AuditFields {
  displayName: string;
  defaultAddressId: string | null;
}
export interface AddressSnapshot {
  label: 'Home' | 'Work' | 'Other';
  addressLine: string;
  area: string;
  city: string;
  pincode: string;
  deliveryInstructions: string;
  phoneNumber?: string;
  latitude?: number | null;
  longitude?: number | null;
}
export interface CustomerAddress extends AddressSnapshot, AuditFields {}
export interface OrderLine {
  menuItemId: string;
  nameSnapshot: string;
  imageAssetKey: string;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  menuRevision: number;
}
interface OrderBase extends AuditFields {
  /** Human-readable shop-local sequence; the UUID entity id remains the API key. */
  dailyOrderNumber?: number;
  shopId: string;
  customerUid: string;
  items: OrderLine[];
  currency: 'INR';
  subtotalPaise: number;
  discountPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  status: OrderStatus;
  statusVersion: number;
  payment: {
    status: 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';
    method?: PaymentMethod;
    cashCollectedAt?: Instant;
  };
  delivery?: DeliveryAssignment | null;
  estimatedPickupAt?: Instant;
  pickupStatus?: PickupStatus;
}
export type Order = OrderBase & (
  { fulfillment: 'pickup'; addressSnapshot: null }
  | { fulfillment: 'delivery'; addressSnapshot: AddressSnapshot }
);
export interface OrderStatusHistory {
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorUid: string;
  actorRole: 'customer' | 'owner' | 'delivery' | 'system';
  statusVersion: number;
  createdAt: Instant;
}
export interface DeliveryAssignment {
  partnerUid: string;
  status: DeliveryStatus;
  statusVersion: number;
}
export interface ShopMembership {
  role: 'owner' | 'delivery';
  active: boolean;
  grantedBy: string;
  grantedAt: Instant;
  displayName?: string;
  email?: string;
  phoneNumber?: string;
}
export type ProfileInput = Pick<CustomerProfile, 'displayName' | 'defaultAddressId'>;
export type AddressInput = Omit<AddressSnapshot, 'phoneNumber' | 'latitude' | 'longitude'> & {
  phoneNumber: string;
  latitude?: number | null;
  longitude?: number | null;
};
export type OwnerMenuPatch = Partial<Pick<MenuItem, 'pricePaise' | 'available'>>;

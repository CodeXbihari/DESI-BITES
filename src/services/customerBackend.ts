import type { CustomerOrderApi } from './customerOrders';
import type { AccountBinding } from './customerAccount';
import type { Repositories } from '../backend/repositories';
import type { Entity, Shop } from '../backend/types';
import type { SearchMenuItem } from '../data/searchMenuData';
export interface CustomerBackend {
  account: AccountBinding;
  orders: CustomerOrderApi;
  repository: Repositories;
  shopId: string;
  shop: Entity<Shop>;
  /** Menu request started alongside the shop during authenticated backend startup. */
  initialMenu?: Promise<SearchMenuItem[]>;
  subscribeToOrders?: (refresh: () => void) => () => void;
}
export async function loadCustomerBackend(_uid: string): Promise<CustomerBackend> {
  throw new Error('Persistent ordering requires the browser with local Firebase emulator sign-in. Demo sessions cannot place orders.');
}

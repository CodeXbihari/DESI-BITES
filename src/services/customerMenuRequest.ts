import type { SearchMenuItem } from '../data/searchMenuData';
import type { CustomerMenuRepository } from './customerMenu';

export interface CustomerMenuSnapshot {
  items: SearchMenuItem[];
  loading: boolean;
  error: string | null;
  source: CustomerMenuRepository['kind'];
  deliveryEnabled?: boolean | null;
  deliveryRadiusMeters?: number;
  menuVersion?: number;
  stale?: boolean;
}

// The provider's effect owns this request and returns its cleanup function.
// Requests are not aborted at the repository layer, but cleaned-up requests
// cannot publish either a success or failure into the current consumer state.
export function startCustomerMenuRequest(
  load: () => Promise<Pick<CustomerMenuSnapshot, 'items' | 'source' | 'deliveryEnabled' | 'deliveryRadiusMeters' | 'menuVersion'>>,
  source: CustomerMenuSnapshot['source'],
  publish: (state: CustomerMenuSnapshot) => void,
  timeoutMs = 15_000,
): () => void {
  let active = true;
  let settled = false;
  const timer = setTimeout(() => {
    if (!active || settled) return;
    settled = true;
    publish({ items: [], loading: false, error: 'Menu request timed out. Check your connection and retry.', source, deliveryEnabled: null });
  }, timeoutMs);
  publish({ items: [], loading: true, error: null, source });
  void Promise.resolve().then(load).then(result => {
    if (active && !settled) { settled = true; clearTimeout(timer); publish({ ...result, loading: false, error: null }); }
  }).catch(() => {
    if (active && !settled) { settled = true; clearTimeout(timer); publish({ items: [], loading: false, error: 'Menu could not be loaded. Please retry.', source, deliveryEnabled: null }); }
  });
  return () => { active = false; clearTimeout(timer); };
}

import type { SearchMenuItem } from '../data/searchMenuData';

/** Keep configured production picks when present; staging/smaller catalogs use
 * their actual server-returned rows instead of rendering empty sections. */
export function resolveHomeMenuSection(items: readonly SearchMenuItem[], preferredIds: readonly string[], limit = 6): SearchMenuItem[] {
  const preferred = preferredIds.map(id => items.find(item => item.id === id)).filter((item): item is SearchMenuItem => !!item);
  return preferred.length ? preferred : items.slice(0, Math.max(0, limit));
}

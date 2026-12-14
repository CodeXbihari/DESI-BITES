import React, { createContext, useContext, useEffect, useState } from 'react';
import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import catalog from '../data/restaurantMenu.json';
import { MENU_IMAGES } from '../data/menuImages';
import { createRepositories } from '../backend/createRepositories';
import { catalogMenuSeed, DEMO_MENU_SHOP, loadCustomerMenu, loadCustomerShopState, type CustomerMenuRepository } from '../services/customerMenu';
import { startCustomerMenuRequest, type CustomerMenuSnapshot } from '../services/customerMenuRequest';

interface MenuState extends CustomerMenuSnapshot {
  retry: () => void;
  shopId: string;
}
const Context = createContext<MenuState | null>(null);

// An emulator bootstrap can supply an already-authenticated, isolated repository.
// This provider never initializes Firebase or redirects an existing Auth session.
export function CustomerMenuProvider({ children, repository, shopId = DEMO_MENU_SHOP }: {
  children: React.ReactNode; repository?: CustomerMenuRepository; shopId?: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<MenuState, 'retry' | 'shopId'>>({ items: [], loading: true, error: null, source: repository?.kind ?? 'demo' });
  useEffect(() => {
    return startCustomerMenuRequest(async () => {
      if (!__DEV__ && !repository) throw new Error('A signed-in Supabase customer session is required to load the production menu.');
      const selected = repository ?? await createRepositories({ authMode: 'mock', platform: Platform.OS === 'android' ? 'android' : 'web', demoMenu: catalogMenuSeed(catalog) });
      const [items, shopState] = await Promise.all([loadCustomerMenu(selected, shopId, key => {
        if (!Object.hasOwn(MENU_IMAGES, key)) throw new Error(`Unknown bundled menu image: ${key}`);
        return Asset.fromModule(MENU_IMAGES[key]).uri;
      }), loadCustomerShopState(selected, shopId)]);
      return { items, source: selected.kind, ...shopState };
    }, repository?.kind ?? 'demo', setState);
  }, [repository, shopId, attempt]);
  useEffect(() => {
    if (!repository) return;
    let active = true;
    const refreshShop = async () => {
      try {
        const shop = await repository.shop.get(shopId);
        if (!active) return;
        if (shop?.data.menuVersion !== undefined && state.menuVersion !== undefined && shop.data.menuVersion !== state.menuVersion) {
          setAttempt(value => value + 1);
          return;
        }
        setState(current => ({ ...current, deliveryEnabled: shop?.data.deliveryEnabled ?? null,
          deliveryRadiusMeters: shop?.data.deliveryRadiusMeters }));
      } catch { /* Keep the last server-confirmed value; checkout still rechecks on the server. */ }
    };
    const timer = setInterval(() => { void refreshShop(); }, 10_000);
    return () => { active = false; clearInterval(timer); };
  }, [repository, shopId, state.menuVersion]);
  return <Context.Provider value={{ ...state, shopId, retry: () => setAttempt(value => value + 1) }}>{children}</Context.Provider>;
}

export function useCustomerMenu() {
  const state = useContext(Context);
  if (!state) throw new Error('CustomerMenuProvider is required.');
  return state;
}

import React, { createContext, useContext, useEffect, useState } from 'react';
import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import catalog from '../data/restaurantMenu.json';
import { MENU_IMAGES } from '../data/menuImages';
import { createRepositories } from '../backend/createRepositories';
import { catalogMenuSeed, DEMO_MENU_SHOP, loadCustomerMenu, loadCustomerShopState, type CustomerMenuRepository } from '../services/customerMenu';
import { startCustomerMenuRequest, type CustomerMenuSnapshot } from '../services/customerMenuRequest';
import { readCustomerMenuCache, writeCustomerMenuCache } from '../services/customerMenuCache';
import type { Entity, Shop } from '../backend/types';

interface MenuState extends CustomerMenuSnapshot {
  retry: () => void;
  shopId: string;
}
const Context = createContext<MenuState | null>(null);

// An emulator bootstrap can supply an already-authenticated, isolated repository.
// This provider never initializes Firebase or redirects an existing Auth session.
export function CustomerMenuProvider({ children, repository, shopId = DEMO_MENU_SHOP, initialShop, initialMenu }: {
  children: React.ReactNode; repository?: CustomerMenuRepository; shopId?: string; initialShop?: Entity<Shop>;
  initialMenu?: Promise<CustomerMenuSnapshot['items']>;
}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<MenuState, 'retry' | 'shopId'>>({ items: [], loading: true, error: null, source: repository?.kind ?? 'demo' });
  useEffect(() => {
    let active = true;
    let settled = false;
    const imageKeysByUri = new Map<string, string>();
    const resolveImage = (key: string) => {
      if (!Object.hasOwn(MENU_IMAGES, key)) throw new Error(`Unknown bundled menu image: ${key}`);
      const uri = Asset.fromModule(MENU_IMAGES[key]).uri;
      imageKeysByUri.set(uri, key);
      return uri;
    };
    // Startup menu snapshots were resolved in the backend service, so seed the
    // reverse map used to persist their bundled image keys.
    for (const [key, module] of Object.entries(MENU_IMAGES)) {
      imageKeysByUri.set(Asset.fromModule(module).uri, key);
    }
    const source = repository?.kind ?? 'demo';
    const publish = (next: CustomerMenuSnapshot) => {
      if (!next.loading) settled = true;
      setState(current => {
        if (next.loading && current.items.length) return { ...next, items: current.items, stale: true };
        if (next.error && current.items.length) return { ...next, items: current.items, stale: true };
        return { ...next, stale: false };
      });
    };
    if (repository?.kind === 'production') {
      void readCustomerMenuCache(AsyncStorage, shopId, resolveImage).then(items => {
        if (!active || settled || !items?.length) return;
        setState(current => current.items.length ? current : { ...current, items, stale: true });
      });
    }
    const stopRequest = startCustomerMenuRequest(async () => {
      if (!__DEV__ && !repository) throw new Error('A signed-in Supabase customer session is required to load the production menu.');
      const selected = repository ?? await createRepositories({ authMode: 'mock', platform: Platform.OS === 'android' ? 'android' : 'web', demoMenu: catalogMenuSeed(catalog) });
      const [items, shopState] = await Promise.all([
        selected.kind === 'production' && initialMenu && attempt === 0
          ? initialMenu
          : loadCustomerMenu(selected, shopId, resolveImage),
        initialShop?.id === shopId ? Promise.resolve({
          deliveryEnabled: initialShop.data.deliveryEnabled,
          menuVersion: initialShop.data.menuVersion,
          ...(initialShop.data.deliveryRadiusMeters === undefined ? {} : { deliveryRadiusMeters: initialShop.data.deliveryRadiusMeters }),
        }) : loadCustomerShopState(selected, shopId),
      ]);
      if (selected.kind === 'production') {
        void writeCustomerMenuCache(AsyncStorage, shopId, items, uri => imageKeysByUri.get(uri));
      }
      return { items, source: selected.kind, ...shopState };
    }, source, publish);
    return () => { active = false; stopRequest(); };
  }, [repository, shopId, initialShop, initialMenu, attempt]);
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

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { customerEmulatorEnabled } from '../../config/customerEmulator';
import { requireNativeStage1 } from '../../config/nativeStage1';
import type { StaffAccess, StaffOrder } from './staffApi.web';
import type { DeliveryStatus } from '../../backend/types';
import { isSupabasePreviewEnabled } from '../../backend/supabase/client';

type Account = { uid: string; name: string; phone: string; shopLocation?: StaffAccess['shopLocation'] };
interface StaffValue {
  account?: Account; loading: boolean; orders: StaffOrder[]; error: string | null;
  reload: () => Promise<void>; advanceOrder: (order: StaffOrder) => Promise<void>;
}
const Context = createContext<StaffValue>({ loading: false, orders: [], error: null, reload: async () => {}, advanceOrder: async () => {} });
const next: Partial<Record<DeliveryStatus, DeliveryStatus>> = { assigned: 'accepted', accepted: 'picked_up', picked_up: 'out_for_delivery', out_for_delivery: 'delivered' };

export function StaffProvider({ children }: { children: React.ReactNode }) {
  const { user, isMockAuth } = useAuth();
  const uid = user?.uid ?? '';
  let nativeEnabled = false;
  if (Platform.OS === 'android') {
    try { const { NativeModules } = require('react-native') as typeof import('react-native'); requireNativeStage1(NativeModules.DesiiStage1Runtime); nativeEnabled = true; }
    catch { nativeEnabled = false; }
  }
  const enabled = Boolean(uid && !isMockAuth && ((Platform.OS === 'web' && customerEmulatorEnabled()) || nativeEnabled
    || isSupabasePreviewEnabled() || (typeof __DEV__ !== 'undefined' && !__DEV__)));
  const [api, setApi] = useState<ReturnType<typeof import('./staffApi.web').createStaffApi> | null>(null);
  const [account, setAccount] = useState<Account>();
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setApi(null);
    if (enabled) void (Platform.OS === 'web' ? import('./staffApi.web') : import('./staffApi.native')).then(module => {
      if (active) { try { setApi(module.createStaffApi(uid)); } catch { setApi(null); } }
    }).catch(() => { if (active) setApi(null); });
    return () => { active = false; };
  }, [enabled, uid]);
  const reload = useCallback(async () => {
    if (!api) { setAccount(undefined); setOrders([]); setLoading(false); return; }
    setLoading(true);
    try {
      const access = await api.access();
      const result = await api.orders();
      setAccount({ uid: access.uid, name: access.displayName, phone: access.phoneNumber, shopLocation: access.shopLocation });
      setOrders(result.orders); setError(null);
    } catch (cause) { setAccount(undefined); setOrders([]); setError(cause instanceof Error ? cause.message : 'Staff access verification failed.'); }
    finally { setLoading(false); }
  }, [api]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    if (!account || !api) return;
    const unsubscribe = api.subscribe?.(() => { void reload(); });
    const timer = setInterval(() => { void reload(); }, 15_000);
    return () => { unsubscribe?.(); clearInterval(timer); };
  }, [account?.uid, api, reload]);
  const advanceOrder = useCallback(async (order: StaffOrder) => {
    if (!api || !order.data.delivery) throw new Error('Order assignment is unavailable.');
    const status = next[order.data.delivery.status];
    if (!status) throw new Error('This delivery is complete.');
    const result = await api.status(order.id, order.data.delivery.statusVersion, status);
    setOrders(current => current.map(item => item.id === order.id ? result.order : item));
  }, [api]);
  return <Context.Provider value={{ account, loading, orders, error, reload, advanceOrder }}>{children}</Context.Provider>;
}

export function useStaff() { return useContext(Context); }

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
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
  reload: () => Promise<void>; advanceOrder: (order: StaffOrder, cashReceived?: boolean) => Promise<void>;
}
const Context = createContext<StaffValue>({ loading: false, orders: [], error: null, reload: async () => {}, advanceOrder: async () => {} });
const next: Partial<Record<DeliveryStatus, DeliveryStatus>> = { assigned: 'accepted', accepted: 'picked_up', picked_up: 'out_for_delivery', out_for_delivery: 'delivered' };
type StaffApi = ReturnType<typeof import('./staffApi.web').createStaffApi>;
type StaffSnapshot = Pick<StaffValue, 'account' | 'orders' | 'loading' | 'error'>;
const empty: StaffSnapshot = { orders: [], loading: false, error: null };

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
  const [connection, setConnection] = useState<{ uid: string; api: StaffApi }>();
  const [snapshot, setSnapshot] = useState<{ uid: string; value: StaffSnapshot }>();
  const [attempt, retry] = useState(0);
  const request = useRef(0);
  const currentUid = useRef(uid);
  currentUid.current = uid;
  const currentApi = useRef<StaffApi | null>(null);
  const api = enabled && connection?.uid === uid ? connection.api : null;
  currentApi.current = api;
  const { account, orders, loading, error } = enabled && snapshot?.uid === uid ? snapshot.value : empty;
  useEffect(() => {
    let active = true;
    if (!enabled) {
      setConnection(undefined);
      setSnapshot(undefined);
      return;
    }
    setSnapshot({ uid, value: { ...empty, loading: true } });
    void (Platform.OS === 'web' ? import('./staffApi.web') : import('./staffApi.native')).then(module => {
      if (active) setConnection({ uid, api: module.createStaffApi(uid) });
    }).catch(cause => { if (active) setSnapshot({ uid, value: { ...empty,
      error: cause instanceof Error ? cause.message : 'Delivery services are unavailable.' } }); });
    return () => { active = false; };
  }, [enabled, uid, attempt]);
  const reload = useCallback(async () => {
    if (!api) { if (enabled) retry(value => value + 1); return; }
    const id = ++request.current;
    const update = (change: (previous: StaffSnapshot) => StaffSnapshot) => {
      if (currentApi.current !== api || currentUid.current !== uid || request.current !== id) return;
      setSnapshot(previous => ({ uid, value: change(previous?.uid === uid ? previous.value : empty) }));
    };
    update(previous => ({ ...previous, loading: true }));
    let verified: Account | undefined;
    try {
      const access = await api.access();
      verified = { uid: access.uid, name: access.displayName, phone: access.phoneNumber, shopLocation: access.shopLocation };
      const result = await api.orders();
      update(() => ({ account: verified, orders: result.orders, loading: false, error: null }));
    } catch (cause) {
      const code = (cause as { code?: string })?.code;
      if (['functions/permission-denied', 'functions/unauthenticated', '42501'].includes(code ?? '')) update(() => empty);
      else update(previous => ({ ...previous, account: verified ?? previous.account, loading: false,
        error: cause instanceof Error ? cause.message : 'Staff access verification failed.' }));
    }
  }, [api, enabled, uid]);
  useEffect(() => { if (api) void reload(); }, [api, reload]);
  useEffect(() => {
    if (!api || (!account && !error)) return;
    const unsubscribe = account ? api.subscribe?.(() => { void reload(); }) : undefined;
    const timer = setInterval(() => { void reload(); }, 15_000);
    return () => { unsubscribe?.(); clearInterval(timer); };
  }, [account?.uid, Boolean(error), api, reload]);
  const advanceOrder = useCallback(async (order: StaffOrder, cashReceived = false) => {
    if (!api || !order.data.delivery) throw new Error('Order assignment is unavailable.');
    const status = next[order.data.delivery.status];
    if (!status) throw new Error('This delivery is complete.');
    const result = await api.status(order.id, order.data.delivery.statusVersion, status, cashReceived);
    if (currentApi.current !== api || currentUid.current !== uid) return;
    setSnapshot(previous => previous?.uid === uid ? { uid, value: { ...previous.value,
      orders: previous.value.orders.map(item => item.id === order.id && (item.data.delivery?.statusVersion ?? 0) < (result.order.data.delivery?.statusVersion ?? 0)
        ? result.order : item) } } : previous);
    void reload();
  }, [api, reload, uid]);
  return <Context.Provider value={{ account, loading, orders, error, reload, advanceOrder }}>{children}</Context.Provider>;
}

export function useStaff() { return useContext(Context); }

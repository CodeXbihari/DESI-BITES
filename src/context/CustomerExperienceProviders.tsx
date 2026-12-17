import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { homeTheme } from '../theme/homeTheme';
import { startBackendConnection, type BackendConnection } from '../services/backendConnection';
import { useAuth } from './AuthContext';
import { CustomerAccountProvider } from './CustomerAccountContext';
import { AppProvider } from './AppContext';
import { CustomerMenuProvider } from './CustomerMenuContext';
import { CustomerOrdersProvider } from './CustomerOrdersContext';
import { customerEmulatorEnabled } from '../config/customerEmulator';
import { loadCustomerBackend, type CustomerBackend } from '../services/customerBackend';
import { DEMO_SHOP_ID } from '../config/shopIds';
import { isSupabasePreviewEnabled } from '../backend/supabase/client';

export function CustomerExperienceProviders({ children }: { children: React.ReactNode }) {
  const { user, isMockAuth, logout, busy } = useAuth(); const uid = user?.uid ?? '';
  const [logoutError, setLogoutError] = useState('');
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<BackendConnection<CustomerBackend>>({ uid: '', loading: false });
  const needsBackend = !!uid && !isMockAuth && (isSupabasePreviewEnabled() || customerEmulatorEnabled() || (typeof __DEV__ !== 'undefined' && !__DEV__));
  useEffect(() => {
    if (needsBackend) return startBackendConnection(uid, () => loadCustomerBackend(uid), setState);
  }, [uid, needsBackend, attempt]);
  const backend = needsBackend && state.uid === uid ? state.backend : undefined;
  if (needsBackend && !backend) return <SafeAreaView style={{ flex: 1, backgroundColor: homeTheme.background }}>
    <View style={{ padding: 24, gap: 18 }}>
      <Text accessibilityRole="header" style={{ fontSize: 24, color: homeTheme.text }}>Desi Bites</Text>
      {state.loading && <ActivityIndicator color={homeTheme.primary} accessibilityLabel="Connecting to customer services" />}
      <Text accessibilityRole={state.error ? 'alert' : undefined} style={{ color: homeTheme.text }}>
        {state.uid === uid && state.error || 'Connecting to customer services…'}</Text>
      {!state.loading && <TouchableOpacity accessibilityRole="button" onPress={() => retry(value => value + 1)} style={{ padding: 14 }}>
        <Text style={{ color: homeTheme.primary }}>Retry connection</Text></TouchableOpacity>}
      <TouchableOpacity accessibilityRole="button" disabled={busy} style={{ padding: 14 }} onPress={() => {
        setLogoutError(''); void logout().catch(() => setLogoutError('Sign out failed. Please retry.'));
      }}><Text style={{ color: homeTheme.primary }}>{busy ? 'Signing out…' : 'Sign out'}</Text></TouchableOpacity>
      {!!logoutError && <Text accessibilityRole="alert">{logoutError}</Text>}
    </View>
  </SafeAreaView>;
  return <CustomerAccountProvider key={uid} binding={backend?.account}><AppProvider serverPricing={backend?.orders.paymentRequired}>
    <CustomerMenuProvider key={`${uid}:${backend?.shopId ?? DEMO_SHOP_ID}`} repository={backend?.repository}
      shopId={backend?.shopId ?? DEMO_SHOP_ID} initialShop={backend?.shop} initialMenu={backend?.initialMenu}>
      <CustomerOrdersProvider api={backend?.orders ?? null} subscribeToOrders={backend?.subscribeToOrders}>{children}</CustomerOrdersProvider>
    </CustomerMenuProvider>
  </AppProvider></CustomerAccountProvider>;
}

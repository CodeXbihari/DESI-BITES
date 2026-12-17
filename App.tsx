import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator, NativeStackScreenProps } from '@react-navigation/native-stack';

import { AuthProvider, useAuth } from './src/context/AuthContext';
import { authErrorMessage } from './src/services/authValidation';
import { CustomerAccountProvider } from './src/context/CustomerAccountContext';
import { CustomerMenuProvider } from './src/context/CustomerMenuContext';
import { CustomerExperienceProviders } from './src/context/CustomerExperienceProviders';
import { useCustomerOrders } from './src/context/CustomerOrdersContext';
import { CustomerOrderDetailsScreen } from './src/screens/CustomerOrderDetailsScreen';
import { AppProvider, useApp } from './src/context/AppContext';
import { colors } from './src/theme/colors';
import { homeTheme } from './src/theme/homeTheme';
import type { SearchMenuItem } from './src/data/searchMenuData';
import { AdminOwnerExperience } from './src/features/admin/AdminOwnerExperience';
import { StaffProvider, useStaff } from './src/features/staff/StaffContext';
import { DeliveryDashboardScreen } from './src/features/staff/DeliveryDashboardScreen';
import { resolveProtectedAppRoute } from './src/features/staff/roleRouting';

import { HomeScreen } from './src/screens/HomeScreen';
import { OrdersScreen } from './src/screens/OrdersScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { LoginScreen } from './src/staging/demoLoginEntry';
import { OtpScreen } from './src/screens/OtpScreen';
import { SearchResultsScreen } from './src/screens/SearchResultsScreen';
import { ReorderScreen } from './src/screens/ReorderScreen';
import { CheckoutScreen } from './src/screens/CheckoutScreen';

import { CartFloatingBar } from './src/components/CartFloatingBar';
import { CartModal } from './src/components/CartModal';
import { subscribeNotificationOpens } from './src/services/notificationOpen';

const ONBOARDING_STORAGE_KEY = '@desi_onboarding_completed';

export type RootStackParamList = {
  Onboarding: undefined;
  Login: undefined;
  Otp: { identifier?: string };
  Main: undefined;
  SearchResults: { query?: string; collection?: 'popular' | 'recommended'; category?: SearchMenuItem['category'] } | undefined;
  Checkout: undefined;
  OrderConfirmation: { orderId: string };
  OrderDetails: { orderId: string };
  OrdersHistory: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const rootNavigationRef = createNavigationContainerRef<RootStackParamList>();

type Tab = 'home' | 'orders' | 'reorder' | 'profile';

interface MainAppProps {
  onLogout: () => void;
  onReplayOnboarding: () => void;
  onOpenSearch: (query: string, collection?: 'popular' | 'recommended', category?: SearchMenuItem['category']) => void;
  onCheckout: () => void;
  onOpenOrder: (id: string) => void;
  onOpenAdmin: () => void;
}

function MainApp({ onLogout, onReplayOnboarding, onOpenSearch, onCheckout, onOpenOrder, onOpenAdmin }: MainAppProps) {
  const insets = useSafeAreaInsets();
  const [currentTab, setCurrentTab] = useState<Tab>('home');
  const [cartBottomSpace, setCartBottomSpace] = useState(0);
  const [tabBarHeight, setTabBarHeight] = useState(styles.tabBar.height + insets.bottom);
  const { cartCount } = useApp();
  const { orders } = useCustomerOrders();
  const isHome = currentTab === 'home';
  const isProfile = currentTab === 'profile';
  const usesLoginPalette = isHome || isProfile;
  const usesThemedTabBar = usesLoginPalette || currentTab === 'orders' || currentTab === 'reorder';
  const activeTabColor = usesThemedTabBar ? homeTheme.primary : colors.primary;
  const inactiveTabColor = usesThemedTabBar ? homeTheme.muted : colors.textMuted;

  // The tab bar already sits outside the screen container. Reserve only the
  // part of the cart's measured height and bottom offset that covers Home.
  const homeBottomInset = cartCount > 0
    ? Math.max(0, cartBottomSpace - tabBarHeight)
    : 0;

  return (
    <SafeAreaView style={[styles.container, usesLoginPalette && styles.homeContainer]} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />

      {/* Screen Container */}
      <View style={styles.screenContainer}>
        {currentTab === 'home' && (
          <HomeScreen
            bottomContentInset={homeBottomInset}
            onOpenSearch={onOpenSearch}
            onOpenMenu={category => onOpenSearch('', undefined, category)}
            onOpenProfile={() => setCurrentTab('profile')}
          />
        )}
        {currentTab === 'orders' && <OrdersScreen onOpenOrder={onOpenOrder} />}
        {currentTab === 'reorder' && <ReorderScreen />}
        {currentTab === 'profile' && (
          <ProfileScreen
            onReplayOnboarding={onReplayOnboarding}
            onLogout={onLogout}
            onAdminOpen={onOpenAdmin}
          />
        )}
      </View>

      {/* Floating Cart bar (shows when cart has items) */}
      <CartFloatingBar bottomOffset={tabBarHeight + 4} onBottomSpaceChange={setCartBottomSpace} variant={isHome ? 'home' : isProfile ? 'profile' : 'default'} />

      {/* Slide-up Modals */}
      <CartModal onCheckout={onCheckout} />

      {/* Bottom Tab Bar */}
      <View
        style={[styles.tabBar, usesThemedTabBar && styles.homeTabBar, { height: 56 + insets.bottom, paddingBottom: insets.bottom }]}
        onLayout={({ nativeEvent: { layout } }) => setTabBarHeight(layout.height)}
      >
        <TouchableOpacity
          style={styles.tabItem}
          onPress={() => setCurrentTab('home')}
          activeOpacity={0.7}
        >
          <Ionicons
            name={currentTab === 'home' ? 'home' : 'home-outline'}
            size={22}
            color={currentTab === 'home' ? activeTabColor : inactiveTabColor}
          />
          <Text
            style={[
              styles.tabLabel,
              usesThemedTabBar && styles.homeTabLabel,
              currentTab === 'home' && styles.tabLabelActive,
              currentTab === 'home' && usesThemedTabBar && styles.homeTabLabelActive,
            ]}
          >
            Home
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.tabItem}
          onPress={() => setCurrentTab('orders')}
          activeOpacity={0.7}
        >
          <View style={styles.tabIconWrap}>
            <Ionicons name={currentTab === 'orders' ? 'receipt' : 'receipt-outline'} size={22} color={currentTab === 'orders' ? activeTabColor : inactiveTabColor} />
            {orders.length > 0 && (
              <View style={[styles.ordersBadge, isProfile && styles.profileOrdersBadge]}>
                <Text style={[styles.ordersBadgeText, isProfile && styles.profileOrdersBadgeText]}>{orders.length}</Text>
              </View>
            )}
          </View>
          <Text
            style={[
              styles.tabLabel,
              usesThemedTabBar && styles.homeTabLabel,
              currentTab === 'orders' && styles.tabLabelActive,
              currentTab === 'orders' && usesThemedTabBar && styles.homeTabLabelActive,
            ]}
          >
            Orders
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.tabItem}
          onPress={() => setCurrentTab('reorder')}
          activeOpacity={0.7}
        >
          <Ionicons name={currentTab === 'reorder' ? 'repeat' : 'repeat-outline'} size={22} color={currentTab === 'reorder' ? activeTabColor : inactiveTabColor} />
          <Text
            style={[
              styles.tabLabel,
              usesThemedTabBar && styles.homeTabLabel,
              currentTab === 'reorder' && styles.tabLabelActive,
              currentTab === 'reorder' && usesThemedTabBar && styles.homeTabLabelActive,
            ]}
          >
            Reorder
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.tabItem}
          onPress={() => setCurrentTab('profile')}
          activeOpacity={0.7}
        >
          <Ionicons
            name={currentTab === 'profile' ? 'person' : 'person-outline'}
            size={22}
            color={currentTab === 'profile' ? activeTabColor : inactiveTabColor}
          />
          <Text
            style={[
              styles.tabLabel,
              usesThemedTabBar && styles.homeTabLabel,
              currentTab === 'profile' && styles.tabLabelActive,
              currentTab === 'profile' && usesThemedTabBar && styles.homeTabLabelActive,
            ]}
          >
            Profile
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

// ── THEMED LOADING SPLASH SCREEN ──
function SplashScreen() {
  return (
    <View style={styles.splashContainer}>
      <StatusBar style="light" />
      <View style={styles.splashEmblem}>
        <View style={styles.splashLotusCenter} />
      </View>
      <Text style={styles.splashTitle}>DESI BITES</Text>
      <View style={styles.splashDivider}>
        <View style={styles.splashLine} />
        <Text style={styles.splashDiamond}>◆</Text>
        <View style={styles.splashLine} />
      </View>
      <Text style={styles.splashSubtitle}>असली स्वाद, घर तक</Text>
      <ActivityIndicator size="small" color="#C69A5B" style={{ marginTop: 24 }} />
    </View>
  );
}

// ── ROOT STACK NAVIGATOR ──
function RootNavigator({ initialRoute, onOnboardingChange, onOpenAdmin }: { initialRoute: 'Onboarding' | 'Login'; onOnboardingChange: (completed: boolean) => void; onOpenAdmin: () => void }) {
  const { user, logout } = useAuth();
  const { setIsCartOpen } = useApp();
  return (
    <Stack.Navigator
      initialRouteName={user ? 'Main' : initialRoute}
      screenOptions={{
        headerShown: false,
        animation: 'fade',
      }}
    >
      <Stack.Group navigationKey={user ? `user-${user.uid}` : 'guest-onboarding'}>
      <Stack.Screen name="Onboarding">
        {({ navigation }: NativeStackScreenProps<RootStackParamList, 'Onboarding'>) => (
          <OnboardingScreen
            onComplete={async () => {
              try {
                await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
              } catch (err) {
                console.warn('Failed to save onboarding state:', err);
              }
              onOnboardingChange(true);
              navigation.replace(user ? 'Main' : 'Login');
            }}
          />
        )}
      </Stack.Screen>

      </Stack.Group>
      {!user ? <Stack.Group navigationKey="guest">
      <Stack.Screen name="Login">
        {({ navigation }: NativeStackScreenProps<RootStackParamList, 'Login'>) => (
          <LoginScreen
            onNavigateToOtp={(identifier) => {
              navigation.navigate('Otp', { identifier });
            }}
            onBackToOnboarding={() => {
              navigation.navigate('Onboarding');
            }}
          />
        )}
      </Stack.Screen>

      <Stack.Screen name="Otp">
        {({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'Otp'>) => (
          <OtpScreen
            identifier={route.params?.identifier}
            onBack={() => {
              navigation.goBack();
            }}
          />
        )}
      </Stack.Screen>

      </Stack.Group> : <Stack.Group navigationKey={user.uid}>
      <Stack.Screen name="Main">
        {({ navigation }: NativeStackScreenProps<RootStackParamList, 'Main'>) => (
          <MainApp
            onOpenOrder={orderId => navigation.navigate('OrderDetails', { orderId })}
            onOpenAdmin={onOpenAdmin}
            onCheckout={() => navigation.navigate('Checkout')}
            onLogout={() => {
              void logout().catch(error => Alert.alert('Sign out failed', authErrorMessage(error)));
            }}
            onReplayOnboarding={async () => {
              try {
                await AsyncStorage.removeItem(ONBOARDING_STORAGE_KEY);
              } catch (err) {
                console.warn('Failed to clear onboarding state:', err);
              }
              onOnboardingChange(false);
              navigation.replace('Onboarding');
            }}
            onOpenSearch={(query, collection, category) => navigation.navigate('SearchResults', { query, collection, category })}
          />
        )}
      </Stack.Screen>

      <Stack.Screen name="SearchResults">
        {({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'SearchResults'>) => (
          <SearchResultsScreen initialQuery={route.params?.query} initialCollection={route.params?.collection} initialCategory={route.params?.category} onBack={() => navigation.goBack()} />
        )}
      </Stack.Screen>

      <Stack.Screen name="Checkout">
        {({ navigation }: NativeStackScreenProps<RootStackParamList, 'Checkout'>) => (
          <CheckoutScreen
            onConfirmed={orderId => navigation.replace('OrderConfirmation', { orderId })}
            onBack={() => {
              navigation.goBack();
            }}
          />
        )}
      </Stack.Screen>

      <Stack.Screen name="OrderConfirmation">{({ navigation, route }) => <CustomerOrderDetailsScreen orderId={route.params.orderId} confirmation
        onBack={() => navigation.navigate('Main')} onHistory={() => navigation.navigate('OrdersHistory')}
        onDetails={() => navigation.navigate('OrderDetails', { orderId: route.params.orderId })} />}</Stack.Screen>
      <Stack.Screen name="OrderDetails">{({ navigation, route }) => <CustomerOrderDetailsScreen orderId={route.params.orderId}
        onBack={() => navigation.goBack()} onHistory={() => navigation.navigate('OrdersHistory')} />}</Stack.Screen>
      <Stack.Screen name="OrdersHistory">{({ navigation }) => <OrdersScreen onBack={() => navigation.goBack()}
        onOpenOrder={orderId => navigation.navigate('OrderDetails', { orderId })} />}</Stack.Screen>
      </Stack.Group>}
    </Stack.Navigator>
  );
}

function AppContent() {
  const { user, initializing, isMockAuth, logout } = useAuth();
  const staff = useStaff();
  const [isLoading, setIsLoading] = useState(true);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);
  const [adminUid, setAdminUid] = useState<string | null>(null);
  const [ownerRoleCheck, setOwnerRoleCheck] = useState<{ uid: string; status: 'pending' | 'owner' | 'not-owner' | 'failed' } | null>(null);
  const ownerCheckSequence = useRef(0);
  const [navigationReady, setNavigationReady] = useState(false);
  const [customerNotificationOrderId, setCustomerNotificationOrderId] = useState<string | null>(null);
  const [staffNotificationOrderId, setStaffNotificationOrderId] = useState<string | null>(null);
  const [ownerNotificationOrderId, setOwnerNotificationOrderId] = useState<string | null>(null);

  useEffect(() => subscribeNotificationOpens(target => {
    if (target.audience === 'staff') setStaffNotificationOrderId(target.orderId);
    else if (target.audience === 'owner') setOwnerNotificationOrderId(target.orderId);
    else setCustomerNotificationOrderId(target.orderId);
  }), []);

  useEffect(() => {
    if (!customerNotificationOrderId || !user || staff.account?.uid === user.uid || adminUid || !navigationReady || !rootNavigationRef.isReady()) return;
    rootNavigationRef.navigate('OrderDetails', { orderId: customerNotificationOrderId });
    setCustomerNotificationOrderId(null);
  }, [customerNotificationOrderId, user?.uid, staff.account?.uid, adminUid, navigationReady]);

  useEffect(() => { setAdminUid(null); }, [user?.uid]);
  // Supabase identities must resolve owner membership from the backend before
  // choosing a route. This applies to staging and production; email text alone
  // never grants owner access.
  useEffect(() => {
    const supabaseAuth = process.env.EXPO_PUBLIC_AUTH_MODE === 'supabase'
      && process.env.EXPO_PUBLIC_DESII_BACKEND === 'supabase';
    if (!supabaseAuth || !user || isMockAuth) {
      setOwnerRoleCheck(null);
      return;
    }
    if (staff.account?.uid === user.uid) {
      setOwnerRoleCheck({ uid: user.uid, status: 'not-owner' });
      return;
    }
    let active = true;
    const sequence = ++ownerCheckSequence.current;
    setOwnerRoleCheck({ uid: user.uid, status: 'pending' });
    const admin = Platform.OS === 'web'
      ? import('./src/features/admin/adminBackend.web')
      : import('./src/features/admin/adminBackend.native');
    void admin.then(({ createAdminApi }) => createAdminApi(user.uid).access()).then(access => {
      if (!active || ownerCheckSequence.current !== sequence) return;
      if (access.uid !== user.uid || access.role !== 'owner') {
        setOwnerRoleCheck({ uid: user.uid, status: 'failed' });
        return;
      }
      setOwnerRoleCheck({ uid: user.uid, status: 'owner' });
      setAdminUid(user.uid);
    }).catch(error => {
      if (!active || ownerCheckSequence.current !== sequence) return;
      const code = (error as { code?: string })?.code;
      if (typeof __DEV__ !== 'undefined' && __DEV__ && process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH === '1') {
        console.warn('[staging-owner-check]', { code: typeof code === 'string' ? code.slice(0, 80) : 'unclassified' });
      }
      // A server-side permission denial is a completed negative owner check.
      // Network, session, and other errors fail closed instead of assuming customer.
      setOwnerRoleCheck({ uid: user.uid,
        status: code === 'functions/permission-denied' || code === '42501' ? 'not-owner' : 'failed' });
    });
    return () => { active = false; };
  }, [user?.uid, staff.account?.uid, isMockAuth]);
  useEffect(() => {
    if (!ownerNotificationOrderId || !user || isMockAuth) return;
    let active = true;
    const admin = Platform.OS === 'web'
      ? import('./src/features/admin/adminBackend.web')
      : import('./src/features/admin/adminBackend.native');
    void admin.then(({ createAdminApi }) => createAdminApi(user.uid).access()).then(access => {
      if (active && access.uid === user.uid && access.role === 'owner') setAdminUid(user.uid);
      else if (active) setOwnerNotificationOrderId(null);
    }).catch(() => { if (active) setOwnerNotificationOrderId(null); });
    return () => { active = false; };
  }, [ownerNotificationOrderId, user?.uid, isMockAuth]);

  useEffect(() => {
    async function checkOnboardingStatus() {
      try {
        const value = await AsyncStorage.getItem(ONBOARDING_STORAGE_KEY);
        setHasCompletedOnboarding(value === 'true');
      } catch (err) {
        console.warn('Failed to read onboarding state:', err);
        setHasCompletedOnboarding(false);
      } finally {
        setIsLoading(false);
      }
    }
    checkOnboardingStatus();
  }, []);

  if (isLoading || initializing) {
    return <SplashScreen />;
  }

  const supabaseIdentity = process.env.EXPO_PUBLIC_AUTH_MODE === 'supabase'
    && process.env.EXPO_PUBLIC_DESII_BACKEND === 'supabase' && !!user && !isMockAuth;
  const ownerCheckCurrent = !!user && ownerRoleCheck?.uid === user.uid;
  const openAdmin = () => {
    if (!user || isMockAuth) return;
    const uid = user.uid;
    const sequence = ++ownerCheckSequence.current;
    setOwnerRoleCheck({ uid, status: 'pending' });
    const admin = Platform.OS === 'web'
      ? import('./src/features/admin/adminBackend.web')
      : import('./src/features/admin/adminBackend.native');
    void admin.then(({ createAdminApi }) => createAdminApi(uid).access()).then(access => {
      if (ownerCheckSequence.current !== sequence || user?.uid !== uid) return;
      if (access.uid !== uid || access.role !== 'owner') {
        setOwnerRoleCheck({ uid, status: 'not-owner' });
        Alert.alert('Shop administration unavailable', 'The server did not confirm owner access for this account.');
        return;
      }
      setOwnerRoleCheck({ uid, status: 'owner' });
      setAdminUid(uid);
    }).catch(error => {
      if (ownerCheckSequence.current !== sequence || user?.uid !== uid) return;
      const code = (error as { code?: string })?.code;
      setOwnerRoleCheck({ uid, status: code === 'functions/permission-denied' || code === '42501' ? 'not-owner' : 'failed' });
      Alert.alert('Shop administration unavailable', code === 'functions/permission-denied' || code === '42501'
        ? 'This account does not have active owner access.'
        : 'Owner access could not be verified. Check your connection and try again.');
    });
  };
  const ownerPending = supabaseIdentity && (!ownerCheckCurrent || ownerRoleCheck.status === 'pending');
  const route = resolveProtectedAppRoute({
    initializing: false,
    uid: user?.uid ?? null,
    identityVerified: !!user && !isMockAuth,
    staffPending: !!user && staff.resolving,
    staffUid: staff.account?.uid,
    staffVerified: !!staff.account && staff.account.uid === user?.uid,
    ownerPending,
    ownerUid: ownerRoleCheck?.uid,
    ownerVerified: supabaseIdentity ? ownerRoleCheck?.status === 'owner' : adminUid === user?.uid,
    verificationFailed: !!user && (!!staff.error || (supabaseIdentity && ownerRoleCheck?.status === 'failed')),
  });

  if (route === 'delivery' && staff.account && user?.uid === staff.account.uid) {
    return <SafeAreaProvider><DeliveryDashboardScreen highlightOrderId={staffNotificationOrderId} onLogout={() => { void logout().catch(error => Alert.alert('Sign out failed', authErrorMessage(error))); }} /></SafeAreaProvider>;
  }

  if (route === 'verifying') {
    return <SafeAreaProvider><SafeAreaView style={styles.container}>
      <StatusBar style="dark" /><View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <ActivityIndicator color={homeTheme.primary} /><Text style={{ marginTop: 12, color: homeTheme.text }}>Verifying your account access…</Text>
      </View></SafeAreaView></SafeAreaProvider>;
  }

  if (route === 'denied' && user) {
    return <SafeAreaProvider><SafeAreaView style={styles.container}>
      <StatusBar style="dark" /><View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 14 }}>
        <Text accessibilityRole="alert" style={{ color: homeTheme.text, textAlign: 'center' }}>We couldn’t verify your account access. Please sign out and try again.</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => { void logout().catch(error => Alert.alert('Sign out failed', authErrorMessage(error))); }}>
          <Text style={{ color: homeTheme.primary, fontWeight: '700' }}>Sign out</Text>
        </TouchableOpacity>
      </View></SafeAreaView></SafeAreaProvider>;
  }

  if (route === 'owner' && adminUid && user?.uid === adminUid) {
    return <SafeAreaProvider><AdminOwnerExperience key={adminUid} uid={adminUid} notificationOrderId={ownerNotificationOrderId}
      onNotificationOpened={() => setOwnerNotificationOrderId(null)}
      onExit={() => { setOwnerNotificationOrderId(null); setAdminUid(null); }} /></SafeAreaProvider>;
  }

  return (
    <SafeAreaProvider>
      <CustomerExperienceProviders>
        <NavigationContainer ref={rootNavigationRef} onReady={() => setNavigationReady(true)}>
          <RootNavigator initialRoute={hasCompletedOnboarding ? 'Login' : 'Onboarding'} onOnboardingChange={setHasCompletedOnboarding} onOpenAdmin={openAdmin} />
        </NavigationContainer>
      </CustomerExperienceProviders>
    </SafeAreaProvider>
  );
}

export default function App() {
  return <AuthProvider><StaffProvider><AppContent /></StaffProvider></AuthProvider>;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  screenContainer: {
    flex: 1,
  },
  homeContainer: {
    backgroundColor: homeTheme.background,
  },
  homeTabBar: {
    backgroundColor: homeTheme.card,
    borderTopColor: homeTheme.border,
    shadowColor: homeTheme.text,
  },
  homeTabLabel: {
    color: homeTheme.muted,
  },
  homeTabLabelActive: {
    color: homeTheme.primary,
  },
  tabBar: {
    flexDirection: 'row',
    height: 56,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.05,
        shadowRadius: 4,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  tabIconWrap: {
    position: 'relative',
  },
  ordersBadge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: colors.primary,
    minWidth: 14,
    height: 14,
    borderRadius: 7,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  ordersBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  profileOrdersBadge: {
    backgroundColor: homeTheme.primary,
  },
  profileOrdersBadgeText: {
    color: homeTheme.background,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginTop: 3,
  },
  tabLabelActive: {
    color: colors.primary,
    fontWeight: '800',
  },
  splashContainer: {
    flex: 1,
    backgroundColor: '#1A0A05',
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashEmblem: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#7A2328',
    borderWidth: 2,
    borderColor: '#C69A5B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  splashLotusCenter: {
    width: 12,
    height: 22,
    backgroundColor: '#C69A5B',
    borderRadius: 6,
  },
  splashTitle: {
    color: '#F5DEB3',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 3,
  },
  splashDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginVertical: 6,
  },
  splashLine: {
    width: 24,
    height: 1,
    backgroundColor: '#C69A5B',
    opacity: 0.5,
  },
  splashDiamond: {
    color: '#C69A5B',
    fontSize: 8,
  },
  splashSubtitle: {
    color: '#C69A5B',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
});

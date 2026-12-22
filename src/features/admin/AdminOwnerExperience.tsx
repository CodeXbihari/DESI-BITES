import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { homeTheme as theme } from '../../theme/homeTheme';
import { AdminButton, AdminEmptyState, AdminMetric, AdminPanel, AdminStatusPill } from './components/AdminUI';
import type { createAdminApi as CreateAdminApi, AdminBootstrap, AdminCategory, AdminCategoryCreate, AdminEntity, AdminMenuCreate, AdminMenuItem, AdminOrder, AdminOrderDetails, AdminOrderPage, ShopStatus } from './adminBackend.web';
import type { createStaffApi as CreateStaffApi, StaffMember } from '../staff/staffApi.web';
import { StaffManagementScreen } from '../staff/StaffManagementScreen';
import { LiveLocationAdminScreen } from './LiveLocationAdminScreen';
import { NotificationSettings } from '../../components/NotificationSettings';
import { isSupabasePreviewEnabled } from '../../config/supabasePreview';

type Api = ReturnType<typeof CreateAdminApi>;
type StaffApi = ReturnType<typeof CreateStaffApi>;
type Page = 'dashboard' | 'orders' | 'menu' | 'categories' | 'settings' | 'team' | 'locations' | 'payments';
const tabs: Array<{ id: Page; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }> = [
  { id: 'dashboard', label: 'Overview', icon: 'grid-outline' }, { id: 'orders', label: 'Orders', icon: 'receipt-outline' },
  { id: 'menu', label: 'Menu', icon: 'restaurant-outline' }, { id: 'categories', label: 'Categories', icon: 'pricetags-outline' },
  { id: 'settings', label: 'Settings', icon: 'settings-outline' }, { id: 'team', label: 'Staff', icon: 'people-outline' },
  { id: 'locations', label: 'Live locations', icon: 'navigate-outline' },
  { id: 'payments', label: 'Payments', icon: 'card-outline' },
];
const statuses: Array<'all' | ShopStatus> = ['all', 'placed', 'accepted', 'preparing', 'packed', 'food_ready', 'completed', 'rejected', 'cancelled'];
const nextStatus: Partial<Record<ShopStatus, ShopStatus>> = { accepted: 'preparing', preparing: 'packed', packed: 'food_ready' };
const labelStatus = (status: string) => status.replace('_', ' ').replace(/^./, value => value.toUpperCase());
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const parsePricePaise = (value: string) => {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value)) return null;
  const [rupeesPart, paisePart = ''] = value.split('.');
  const paise = Number(rupeesPart) * 100 + Number(paisePart.padEnd(2, '0'));
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
};
const date = (instant: { seconds: number }) => new Date(instant.seconds * 1000).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

export function AdminOwnerExperience({ uid, onExit, adminApi, staffApi: providedStaffApi, notificationOrderId, onNotificationOpened }: {
  uid: string; onExit: () => void; adminApi?: Api; staffApi?: StaffApi;
  notificationOrderId?: string | null; onNotificationOpened?: () => void;
}) {
  const [api, setApi] = useState<Api | null>(adminApi ?? null);
  const [staffApi, setStaffApi] = useState<StaffApi | null>(providedStaffApi ?? null);
  const [clientRetry, setClientRetry] = useState(0);
  const [page, setPage] = useState<Page>('dashboard');
  const [bootstrap, setBootstrap] = useState<AdminBootstrap | null>(null);
  const [orderPage, setOrderPage] = useState<AdminOrderPage>({ orders: [], more: false });
  const [orderFilter, setOrderFilter] = useState<'all' | ShopStatus>('all');
  const [detail, setDetail] = useState<AdminOrderDetails | null>(null);
  const [historyOrders, setHistoryOrders] = useState<AdminEntity<AdminOrder>[]>([]);
  const [historyUid, setHistoryUid] = useState<string | null>(null);
  const [historyMore, setHistoryMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accessChecked, setAccessChecked] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [team, setTeam] = useState<StaffMember[]>([]);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [readyDeliveries, setReadyDeliveries] = useState<AdminOrderPage>({ orders: [], more: false });
  const [paymentRows, setPaymentRows] = useState<Array<Record<string, any>>>([]);
  const [paymentCursor, setPaymentCursor] = useState<string | null>(null);
  const [paymentMore, setPaymentMore] = useState(false);
  const [refundAmounts, setRefundAmounts] = useState<Record<string, string>>({});
  const [refundKeys, setRefundKeys] = useState<Record<string, string>>({});
  const loadRequest = useRef(0);
  const visibleOrderId = useRef<string | undefined>(undefined);
  visibleOrderId.current = detail?.order.id;
  const teamRequest = useRef(0);

  useEffect(() => {
    let active = true;
    setApi(adminApi ?? null);
    setStaffApi(providedStaffApi ?? null);
    if (adminApi && providedStaffApi) return () => { active = false; };
    const modules = Platform.OS === 'web'
      ? Promise.all([import('./adminBackend.web'), import('../staff/staffApi.web')])
      : Promise.all([import('./adminBackend.native'), import('../staff/staffApi.native')]);
    void modules.then(([adminModule, staffModule]) => {
      if (!active) return;
      try {
        setApi(adminApi ?? adminModule.createAdminApi(uid));
        setStaffApi(providedStaffApi ?? staffModule.createStaffApi(uid));
      } catch (cause) {
        setError(message(cause)); setAccessChecked(true); setBusy(false);
      }
    }).catch(cause => {
      if (active) { setError(message(cause)); setAccessChecked(true); setBusy(false); }
    });
    return () => { active = false; };
  }, [uid, adminApi, providedStaffApi, clientRetry]);

  const load = useCallback(async (refresh = false) => {
    if (!api) return;
    const request = ++loadRequest.current;
    refresh ? setRefreshing(true) : setBusy(true); setError(null);
    try {
      // This callable verifies the current UID's active owner membership before returning any shop data.
      await api.access();
      if (request !== loadRequest.current) return;
      setAuthorized(true); setAccessChecked(true);
      const [summary, orders] = await Promise.all([api.bootstrap('today'), api.orders(orderFilter, null)]);
      if (request !== loadRequest.current) return;
      setBootstrap(summary); setOrderPage(orders);
      const orderId = visibleOrderId.current;
      if (orderId) {
        const updated = await api.order(orderId);
        if (request === loadRequest.current) setDetail(current => current?.order.id === orderId ? updated : current);
      }
    } catch (cause) {
      if (request !== loadRequest.current) return;
      const code = (cause as { code?: string })?.code;
      if (['functions/permission-denied', 'functions/unauthenticated', '42501'].includes(code ?? '')) setAuthorized(false);
      setError(message(cause)); setAccessChecked(true);
    } finally {
      if (request === loadRequest.current) { setBusy(false); setRefreshing(false); }
    }
  }, [api, orderFilter]);
  useEffect(() => { void load(); return () => { loadRequest.current++; }; }, [load]);
  const loadTeam = useCallback(async (cursor: string | null = null) => {
    if (!staffApi || !api) return;
    const request = ++teamRequest.current;
    try {
      const [teamResult, pageResult] = await Promise.all([staffApi.team(), api.orders('food_ready', cursor)]);
      if (request !== teamRequest.current) return;
      setTeam(teamResult.members);
      setReadyDeliveries(previous => ({ ...pageResult, orders: cursor
        ? [...new Map([...previous.orders, ...pageResult.orders].map(order => [order.id, order])).values()]
        : pageResult.orders }));
      setTeamError(null);
    } catch (cause) { if (request === teamRequest.current) setTeamError(message(cause)); }
  }, [api, staffApi]);
  useEffect(() => { if (authorized && page === 'team') void loadTeam(); }, [authorized, page, loadTeam]);
  useEffect(() => {
    if (!authorized || !api) return;
    const refresh = () => {
      void load(true);
      if (page === 'team') void loadTeam();
    };
    const unsubscribe = api.subscribe?.(refresh);
    const timer = setInterval(refresh, 15_000);
    return () => { unsubscribe?.(); clearInterval(timer); };
  }, [authorized, load, api, page, loadTeam]);

  async function perform(key: string, action: () => Promise<unknown>, reload = true) {
    setSaving(key); setActionError(null);
    try {
      await action();
      if (key === 'status' && detail) setDetail(await api!.order(detail.order.id));
      if ((key === 'pickup-lifecycle' || key === 'delivery-cancel') && detail) setDetail(await api!.order(detail.order.id));
      if (reload) await load(true);
    }
    catch (cause) { setActionError(message(cause)); }
    finally { setSaving(null); }
  }
  const openOrder = useCallback(async (orderId: string) => {
    if (!api) return;
    setSaving('order-detail'); setActionError(null);
    try { setDetail(await api.order(orderId)); }
    catch (cause) { setActionError(message(cause)); }
    finally { setSaving(null); }
  }, [api]);
  useEffect(() => {
    if (!authorized || !notificationOrderId) return;
    onNotificationOpened?.();
    setPage('orders');
    setHistoryUid(null);
    void openOrder(notificationOrderId);
  }, [authorized, notificationOrderId, onNotificationOpened, openOrder]);
  async function loadMoreOrders() {
    const last = orderPage.orders.at(-1); if (!last || !orderPage.more || saving) return;
    setSaving('orders-page'); setActionError(null);
    try { const next = await api!.orders(orderFilter, last.id); setOrderPage(current => ({ ...next, orders: [...current.orders, ...next.orders] })); }
    catch (cause) { setActionError(message(cause)); }
    finally { setSaving(null); }
  }
  async function openCustomerHistory(customerUid: string) {
    setHistoryUid(customerUid); setHistoryOrders([]); setHistoryMore(false); setSaving('customer-history'); setActionError(null);
    try { const result = await api!.customerOrders(customerUid); setHistoryOrders(result.orders); setHistoryMore(result.more); }
    catch (cause) { setActionError(message(cause)); }
    finally { setSaving(null); }
  }
  async function loadMoreCustomerHistory() {
    if (!historyUid || !historyMore || saving) return;
    const last = historyOrders.at(-1); if (!last) return;
    setSaving('customer-history'); setActionError(null);
    try { const result = await api!.customerOrders(historyUid, last.id); setHistoryOrders(current => [...current, ...result.orders]); setHistoryMore(result.more); }
    catch (cause) { setActionError(message(cause)); }
    finally { setSaving(null); }
  }
  async function loadMoreHistory() {
    if (!detail?.more || saving) return;
    const after = detail.history.at(-1)?.data.statusVersion;
    if (after === undefined) return;
    setSaving('history-page'); setActionError(null);
    try { const next = await api!.order(detail.order.id, after); setDetail(current => current ? { ...next, history: [...current.history, ...next.history] } : next); }
    catch (cause) { setActionError(message(cause)); }
    finally { setSaving(null); }
  }
  async function loadPayments(afterId: string | null = null, append = false) {
    if (!api) return;
    setSaving('payments'); setActionError(null);
    try {
      const page = await api.paymentLedger(afterId);
      setPaymentRows(current => append ? [...current, ...page.payments] : page.payments);
      setPaymentCursor(page.nextCursor); setPaymentMore(page.more);
    } catch (cause) { setActionError(message(cause)); }
    finally { setSaving(null); }
  }
  async function confirmRefund(amountPaise: number, paymentId: string) {
    const messageText = `Request a Razorpay refund of ${rupees(amountPaise)}? This action cannot be undone.`;
    if (Platform.OS === 'web') return typeof window !== 'undefined' && window.confirm(messageText);
    return await new Promise<boolean>(resolve => Alert.alert('Confirm refund', messageText, [
      { text: 'Keep payment', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Refund', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }));
  }
  async function refundOwnerPayment(payment: Record<string, any>) {
    const intentId = String(payment.id ?? ''), amountPaise = parsePricePaise(refundAmounts[intentId] ?? '');
    if (!intentId || amountPaise === null) { setActionError('Enter a positive refund amount with at most two decimal places.'); return; }
    if (!await confirmRefund(amountPaise, intentId)) return;
    const idempotencyKey = refundKeys[intentId] ?? `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
    setRefundKeys(current => ({ ...current, [intentId]: idempotencyKey }));
    setSaving(`refund-${intentId}`); setActionError(null);
    try {
      await api!.refundPayment(intentId, amountPaise, idempotencyKey);
      setRefundKeys(current => { const next = { ...current }; delete next[intentId]; return next; });
      await loadPayments(null);
    } catch (cause) { setActionError(message(cause)); }
    finally { setSaving(null); }
  }
  async function reconcileOwnerPayment(intentId: string) {
    setSaving(`reconcile-${intentId}`); setActionError(null);
    try { await api!.reconcilePayment(intentId); await loadPayments(null); }
    catch (cause) { setActionError(message(cause)); }
    finally { setSaving(null); }
  }

  const filteredMenu = bootstrap?.menu.filter(item => `${item.data.name} ${bootstrap.categories.find(category => category.id === item.data.categoryId)?.data.name ?? ''}`.toLowerCase().includes(search.toLowerCase())) ?? [];
  const filteredCategories = bootstrap?.categories.filter(item => item.data.name.toLowerCase().includes(search.toLowerCase())) ?? [];
  const filteredOrders = orderPage.orders;

  if (!api || !staffApi) return <SafeAreaView style={styles.safe}><View style={styles.center}>
    {busy && !error ? <><ActivityIndicator color={theme.primary} /><Text style={styles.muted}>Connecting to shop services…</Text></>
      : <><Text style={styles.bold}>Shop services are unavailable</Text><Text style={styles.muted}>{error ?? 'The configured backend client could not be loaded.'}</Text>
        <AdminButton label="Retry" onPress={() => { setError(null); setAccessChecked(false); setBusy(true); setClientRetry(value => value + 1); }} />
        <AdminButton label="Back to customer app" onPress={onExit} /></>}
  </View></SafeAreaView>;

  if (!authorized) return <SafeAreaView style={styles.safe}><View style={styles.center}>{!accessChecked ? <><ActivityIndicator color={theme.primary} /><Text style={styles.muted}>Verifying shop owner access…</Text></> : <><Text style={styles.bold}>Owner access required</Text><Text style={styles.muted}>{error ?? 'This account is not an active owner for this shop.'}</Text>{error && !error.includes('not an active owner') ? <AdminButton label="Retry" onPress={() => void load(true)} /> : null}<AdminButton label="Back to customer app" onPress={onExit} /></>}</View></SafeAreaView>;

  return <SafeAreaView style={styles.safe}>
    <View style={styles.header}>
      <View style={styles.brand}><View style={styles.brandIcon}><Ionicons name="restaurant" size={20} color="#FFF" /></View><View style={styles.brandCopy}><Text style={styles.brandTitle}>DESI BITES</Text><Text numberOfLines={1} ellipsizeMode="tail" style={styles.brandSub}>{bootstrap?.shop.data.name ?? 'Shop management'} · OWNER</Text></View></View>
      <View style={styles.headerActions}><Text style={styles.secure}><Ionicons name="shield-checkmark" size={13} color="#477444" /> Server verified</Text><Pressable accessibilityRole="button" onPress={onExit} style={styles.exit}><Ionicons name="arrow-back" size={15} color={theme.primary} /><Text style={styles.exitText}>Customer app</Text></Pressable></View>
    </View>
    <View style={styles.nav}>
      <ScrollView horizontal style={styles.navScroll} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.navTabs}>
        {tabs.map(tab => <Pressable key={tab.id} onPress={() => { setPage(tab.id); setDetail(null); setHistoryUid(null); if (tab.id === 'payments') void loadPayments(null); }} accessibilityRole="button" accessibilityState={{ selected: page === tab.id }} style={[styles.navItem, page === tab.id && styles.navSelected]}><Ionicons name={tab.icon} size={16} color={page === tab.id ? theme.primary : theme.muted} /><Text style={[styles.navText, page === tab.id && styles.navTextSelected]}>{tab.label}</Text></Pressable>)}
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh admin data" onPress={() => page === 'payments' ? void loadPayments(null) : void load(true)} style={styles.refresh}><Ionicons name="refresh" size={17} color={theme.primary} /></Pressable>
    </View>
    {error ? <View style={styles.error}><Text style={styles.errorText}>{error}</Text><AdminButton label="Retry" onPress={() => void load(true)} compact /></View> : null}
    {actionError ? <Pressable onPress={() => setActionError(null)} style={styles.actionError}><Text style={styles.errorText}>{actionError}</Text><Text style={styles.dismiss}>Dismiss</Text></Pressable> : null}
    {busy && !bootstrap ? <View style={styles.center}><ActivityIndicator color={theme.primary} /><Text style={styles.muted}>Loading shop data…</Text></View> : !bootstrap ? <View style={styles.center}><Text style={styles.muted}>Shop data is unavailable.</Text><AdminButton label="Retry" onPress={() => void load(true)} /></View> : <ScrollView key={`${page}-${detail?.order.id ?? ''}-${historyUid ?? ''}`} style={styles.scroll} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={theme.primary} />}>
      {detail ? <OrderDetails detail={detail} saving={saving} onBack={() => setDetail(null)} onChange={status => void perform('status', () => api!.status(detail.order.id, detail.order.data.statusVersion, status))} onPickupLifecycle={status => void perform('pickup-lifecycle', () => api!.pickupLifecycle(detail.order.id, status))} onCancelDelivery={() => void perform('delivery-cancel', () => api!.cancelDelivery(detail.order.id, detail.order.data.delivery?.statusVersion ?? 0))} onHistory={openCustomerHistory} onMoreHistory={loadMoreHistory} />
        : historyUid ? <CustomerHistory uid={historyUid} orders={historyOrders} onBack={() => setHistoryUid(null)} onOpen={openOrder} saving={saving} more={historyMore} onMore={loadMoreCustomerHistory} />
        : page === 'dashboard' ? <Dashboard bootstrap={bootstrap} orders={filteredOrders} onOpen={openOrder} onPage={setPage} />
        : page === 'orders' ? <Orders orders={filteredOrders} filter={orderFilter} onFilter={value => { setOrderFilter(value); setOrderPage({ orders: [], more: false }); }} onOpen={openOrder} onMore={loadMoreOrders} more={orderPage.more} saving={saving} onHistory={openCustomerHistory} />
        : page === 'menu' ? <Menu items={filteredMenu} categories={bootstrap.categories} search={search} setSearch={setSearch} saving={saving}
          onCreate={item => void perform('menu-create', () => api!.menuCreate(item))}
          onPatch={(item, patch) => void perform(item.id, () => api!.menu(item, patch))} />
        : page === 'categories' ? <Categories items={filteredCategories} allCategories={bootstrap.categories} search={search} setSearch={setSearch} saving={saving} onCreate={category => void perform('category-create', () => api!.categoryCreate(category))} onPatch={(item, patch) => void perform(item.id, () => api!.category(item, patch))} />
        : page === 'team' ? <>{teamError ? <View style={styles.error}><Text style={styles.errorText}>{teamError}</Text><AdminButton label="Retry" compact onPress={() => void loadTeam()} /></View> : null}<StaffManagementScreen api={staffApi} members={team} orders={readyDeliveries.orders} onRefresh={() => { void loadTeam(); void load(true); }} />{readyDeliveries.more ? <AdminButton label="More ready orders" onPress={() => { const last = readyDeliveries.orders.at(-1); if (last) void loadTeam(last.id); }} /> : null}</>
        : page === 'locations' ? <LiveLocationAdminScreen uid={uid} />
        : page === 'payments' ? <Payments rows={paymentRows} saving={saving} more={paymentMore} onMore={() => paymentCursor && void loadPayments(paymentCursor, true)} onReconcile={reconcileOwnerPayment} onRefund={refundOwnerPayment} refundAmounts={refundAmounts} setRefundAmounts={setRefundAmounts} />
        : <Settings bootstrap={bootstrap} saving={saving} onToggle={(key, value) => void perform('shop', async () => { const saved = await api!.shop(bootstrap.shop, { [key]: value }); setBootstrap(current => current ? { ...current, shop: saved } : current); })}
          onSaveLocation={location => void perform('shop', async () => { const saved = await api!.shop(bootstrap.shop, { shopLocation: location }); setBootstrap(current => current ? { ...current, shop: saved } : current); })}
          onSaveZones={zones => void perform('shop', async () => { const saved = await api!.shop(bootstrap.shop, { deliveryZones: zones }); setBootstrap(current => current ? { ...current, shop: saved } : current); })} />}
      {!detail && !historyUid && page === 'settings' && isSupabasePreviewEnabled() ? <NotificationSettings ownerOnly /> : null}
    </ScrollView>}
  </SafeAreaView>;
}

function Dashboard({ bootstrap, orders, onOpen, onPage }: { bootstrap: AdminBootstrap; orders: AdminEntity<AdminOrder>[]; onOpen: (id: string) => void; onPage: (page: Page) => void }) {
  const counts = bootstrap.counts;
  return <><Title title="Shop dashboard" subtitle="Today’s orders and kitchen queue" /><View style={styles.metrics}>
    <AdminMetric label="Orders today" value={String(counts.total ?? 0)} icon="receipt-outline" />
    <AdminMetric label="New" value={String(counts.placed ?? 0)} icon="time-outline" accent />
    <AdminMetric label="Accepted" value={String(counts.accepted ?? 0)} icon="checkmark-circle-outline" />
    <AdminMetric label="Preparing" value={String((counts.preparing ?? 0) + (counts.packed ?? 0))} icon="flame-outline" />
    <AdminMetric label="Ready" value={String(counts.food_ready ?? 0)} icon="restaurant-outline" />
    <AdminMetric label="Completed" value={String(counts.completed ?? 0)} icon="checkmark-done-outline" />
    <AdminMetric label="Rejected / cancelled" value={String((counts.rejected ?? 0) + (counts.cancelled ?? 0))} icon="close-circle-outline" />
  </View><Section title="Recent orders" trailing={<Pressable onPress={() => onPage('orders')}><Text style={styles.link}>All orders ›</Text></Pressable>} />{orders.length ? orders.slice(0, 8).map(item => <OrderRow key={item.id} item={item} onPress={() => onOpen(item.id)} />) : <AdminPanel><AdminEmptyState title="No orders today" detail="New orders will appear here after customers place them." /></AdminPanel>}<Section title="Catalog" /><View style={styles.summaryRow}><Text style={styles.body}>Menu items</Text><Text style={styles.bold}>{bootstrap.menu.length}</Text><Text style={styles.body}>Categories</Text><Text style={styles.bold}>{bootstrap.categories.length}</Text></View></>;
}

function Orders({ orders, filter, onFilter, onOpen, onMore, more, saving, onHistory }: { orders: AdminEntity<AdminOrder>[]; filter: 'all' | ShopStatus; onFilter: (status: 'all' | ShopStatus) => void; onOpen: (id: string) => void; onMore: () => void; more: boolean; saving: string | null; onHistory: (uid: string) => void }) {
  return <><Title title="Orders" subtitle="Production kitchen actions require verified payment." /><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>{statuses.map(status => <Pressable key={status} onPress={() => onFilter(status)} style={[styles.filter, filter === status && styles.filterActive]}><Text style={[styles.filterText, filter === status && styles.filterTextActive]}>{status === 'all' ? 'All orders' : labelStatus(status)}</Text></Pressable>)}</ScrollView>{orders.length ? orders.map(item => <OrderRow key={item.id} item={item} onPress={() => onOpen(item.id)} customerAction={() => onHistory(item.data.customerUid)} />) : <AdminPanel><AdminEmptyState title="No matching orders" detail="Choose another status or refresh when new orders arrive." /></AdminPanel>}{more ? <AdminButton label={saving === 'orders-page' ? 'Loading…' : 'Load more orders'} disabled={Boolean(saving)} onPress={onMore} /> : null}</>;
}

function OrderRow({ item, onPress, customerAction }: { item: AdminEntity<AdminOrder>; onPress: () => void; customerAction?: () => void }) {
  const order = item.data;
  const pill = order.status === 'placed' ? 'new' : order.status === 'food_ready' ? 'ready' : order.status === 'completed' ? 'completed'
    : order.status === 'rejected' || order.status === 'cancelled' ? 'cancelled'
      : order.status === 'packed' ? 'preparing' : order.status;
  const paymentLabel = order.payment.method === 'cash_on_delivery' ? order.payment.status === 'paid' ? 'COD · Cash collected' : 'COD · Cash due' : `Razorpay · ${order.payment.status}`;
  return <Pressable onPress={onPress} style={styles.orderRow} accessibilityRole="button"><View style={styles.orderMain}><Text style={styles.bold}>#{item.id}</Text><Text style={styles.muted}>{date(order.createdAt)} · {order.items.reduce((sum, line) => sum + line.quantity, 0)} items</Text><Text style={styles.body}>{order.fulfillment === 'delivery' ? `${order.addressSnapshot?.area}` : 'Pickup'} · {paymentLabel}</Text></View><View style={styles.orderSide}><AdminStatusPill status={pill} label={labelStatus(order.status)} /><Text style={styles.bold}>{rupees(order.totalPaise)}</Text>{customerAction ? <Pressable onPress={event => { event.stopPropagation(); customerAction(); }}><Text style={styles.link}>Customer history</Text></Pressable> : null}</View></Pressable>;
}

function OrderDetails({ detail, saving, onBack, onChange, onPickupLifecycle, onCancelDelivery, onHistory, onMoreHistory }: { detail: AdminOrderDetails; saving: string | null; onBack: () => void; onChange: (status: ShopStatus) => void; onPickupLifecycle: (status: 'collected' | 'cancelled') => void; onCancelDelivery: () => void; onHistory: (uid: string) => void; onMoreHistory: () => void }) {
  const order = detail.order.data, next = nextStatus[order.status];
  return <><AdminButton label="Back to orders" onPress={onBack} compact /><Title title={`Order #${detail.order.id}`} subtitle={`${date(order.createdAt)} · ${order.fulfillment === 'delivery' ? 'Delivery' : 'Pickup'}`} /><AdminPanel><View style={styles.detailHead}><Text style={styles.bold}>Order status</Text><Text style={styles.bold}>{labelStatus(order.status)}</Text></View>{order.status === 'placed' ? <View style={styles.editRow}><AdminButton label="Accept order" disabled={Boolean(saving)} onPress={() => onChange('accepted')} tone="primary" /><AdminButton label="Reject order" disabled={Boolean(saving)} onPress={() => onChange('rejected')} /></View> : null}{next ? <AdminButton label={`Move to ${labelStatus(next)}`} disabled={Boolean(saving)} onPress={() => onChange(next)} tone="primary" /> : null}{order.status === 'food_ready' && order.fulfillment === 'pickup' && (order.pickupStatus ?? 'awaiting_collection') === 'awaiting_collection' ? <AdminButton label="Mark collected" disabled={Boolean(saving)} onPress={() => onPickupLifecycle('collected')} tone="primary" /> : null}{order.fulfillment === 'delivery' && order.delivery && !['delivered', 'cancelled'].includes(order.delivery.status) && order.status !== 'cancelled' ? <AdminButton label="Cancel delivery" disabled={Boolean(saving)} onPress={onCancelDelivery} /> : null}{order.fulfillment === 'pickup' && order.status !== 'completed' && order.status !== 'rejected' && order.status !== 'cancelled' ? <AdminButton label="Cancel pickup" disabled={Boolean(saving)} onPress={() => onPickupLifecycle('cancelled')} /> : null}<Text style={styles.note}>{order.fulfillment === 'pickup' ? `Pickup ${labelStatus(order.pickupStatus ?? 'awaiting_collection')}. ` : order.delivery ? `Delivery ${labelStatus(order.delivery.status)}. ` : ''}Status changes are recorded with a server timestamp. Payment: {order.payment.status}.</Text></AdminPanel><Section title="Items" />{order.items.map((line, index) => <View key={`${line.menuItemId}-${index}`} style={styles.line}><Text style={styles.body}>{line.quantity} × {line.nameSnapshot}</Text><Text style={styles.bold}>{rupees(line.lineTotalPaise)}</Text></View>)}<AdminPanel><View style={styles.line}><Text style={styles.body}>Subtotal</Text><Text style={styles.body}>{rupees(order.subtotalPaise)}</Text></View><View style={styles.line}><Text style={styles.body}>Discount</Text><Text style={styles.body}>−{rupees(order.discountPaise)}</Text></View><View style={styles.line}><Text style={styles.body}>Delivery fee</Text><Text style={styles.body}>{rupees(order.deliveryFeePaise)}</Text></View><View style={styles.line}><Text style={styles.bold}>Total · {order.payment.status}</Text><Text style={styles.bold}>{rupees(order.totalPaise)}</Text></View></AdminPanel>{order.fulfillment === 'delivery' && order.addressSnapshot ? <AdminPanel><Text style={styles.bold}>Delivery address</Text><Text style={styles.body}>{order.addressSnapshot.addressLine}, {order.addressSnapshot.area} {order.addressSnapshot.pincode}</Text>{order.addressSnapshot.phoneNumber ? <Text style={styles.body}>Delivery contact: {order.addressSnapshot.phoneNumber}</Text> : null}<Text style={styles.note}>{order.addressSnapshot.deliveryInstructions}</Text></AdminPanel> : null}<Section title="Customer" /><AdminPanel><Text style={styles.bold}>{detail.customer.displayName ?? 'Customer'}</Text><Text style={styles.body}>{detail.customer.phoneNumber ?? 'Phone unavailable'}</Text><AdminButton label="View customer order history" onPress={() => onHistory(order.customerUid)} compact /></AdminPanel><Section title="Status history" />{detail.history.length ? detail.history.map(event => <View key={event.id} style={styles.historyRow}><Text style={styles.bold}>{event.data.fromStatus ? labelStatus(event.data.fromStatus) : 'Order created'} → {labelStatus(event.data.toStatus)}</Text><Text style={styles.muted}>{date(event.data.createdAt)} · {event.data.actorRole}</Text></View>) : <Text style={styles.body}>No status history returned.</Text>}{detail.more ? <AdminButton label={saving === 'history-page' ? 'Loading history…' : 'Load more history'} disabled={Boolean(saving)} onPress={onMoreHistory} compact /> : null}</>;
}

function CustomerHistory({ uid, orders, onBack, onOpen, saving, more, onMore }: { uid: string; orders: AdminEntity<AdminOrder>[]; onBack: () => void; onOpen: (id: string) => void; saving: string | null; more: boolean; onMore: () => void }) {
  return <><AdminButton label="Back to order" onPress={onBack} compact /><Title title="Customer order history" subtitle={`Customer ${uid}`} />{orders.length ? orders.map(item => <OrderRow key={item.id} item={item} onPress={() => onOpen(item.id)} />) : saving ? <ActivityIndicator color={theme.primary} /> : <AdminPanel><AdminEmptyState title="No order history" detail="No orders were found for this customer." /></AdminPanel>}{more ? <AdminButton label="Load more history" disabled={Boolean(saving)} onPress={onMore} compact /> : null}</>;
}

function Payments({ rows, saving, more, onMore, onReconcile, onRefund, refundAmounts, setRefundAmounts }: {
  rows: Array<Record<string, any>>; saving: string | null; more: boolean; onMore: () => void;
  onReconcile: (intentId: string) => void; onRefund: (payment: Record<string, any>) => void;
  refundAmounts: Record<string, string>; setRefundAmounts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}) {
  return <><Title title="Payment ledger" subtitle="Server-recorded Razorpay transactions, webhook/reconciliation state, and refund history." />
    <Text style={styles.note}>Refunds are sent to Razorpay only after confirmation. Pending refunds reserve their amount until provider confirmation; retry a pending refund using its existing idempotency key.</Text>
    {!rows.length ? <AdminPanel>{saving === 'payments' ? <ActivityIndicator color={theme.primary} /> : <AdminEmptyState title="No payment records" detail="Verified and pending payment intents for this shop will appear here." />}</AdminPanel> : rows.map(payment => {
      const intentId = String(payment.id ?? ''), amount = Number(payment.amountPaise ?? 0), refunded = Number(payment.refundedAmountPaise ?? 0), reserved = Number(payment.reservedRefundAmountPaise ?? 0);
      const remaining = Math.max(0, amount - refunded - reserved), refunds = Array.isArray(payment.refunds) ? payment.refunds as Array<Record<string, any>> : [];
      return <AdminPanel key={intentId}>
        <View style={styles.line}><Text style={styles.bold}>Payment {String(payment.providerPaymentId ?? payment.providerOrderId ?? intentId)}</Text><AdminStatusPill status={String(payment.status ?? 'pending') as any} /></View>
        <Text style={styles.body}>Order {String(payment.orderId ?? 'not placed')} · {String(payment.providerId ?? 'provider unavailable')} · {payment.createdAt?.seconds ? date(payment.createdAt) : 'Date unavailable'}</Text>
        <View style={styles.line}><Text style={styles.body}>Captured amount</Text><Text style={styles.bold}>{rupees(amount)} {String(payment.currency ?? '')}</Text></View>
        <View style={styles.line}><Text style={styles.body}>Refunded · reserved · remaining</Text><Text style={styles.body}>{rupees(refunded)} · {rupees(reserved)} · {rupees(remaining)}</Text></View>
        <Text style={styles.note}>Intent {intentId} · provider order {String(payment.providerOrderId ?? 'pending')} · provider payment {String(payment.providerPaymentId ?? 'pending')}</Text>
        {refunds.length ? <><Text style={styles.bold}>Refund history</Text>{refunds.map(refund => <Text key={String(refund.id)} style={styles.note}>{rupees(Number(refund.amountPaise ?? 0))} · {String(refund.status)} · {String(refund.providerRefundId ?? 'provider reference pending')}</Text>)}</> : null}
        <View style={styles.editRow}><TextInput value={refundAmounts[intentId] ?? (remaining ? (remaining / 100).toFixed(2) : '0.00')} onChangeText={value => setRefundAmounts(current => ({ ...current, [intentId]: value }))} keyboardType="decimal-pad" accessibilityLabel={`Refund amount for ${intentId}`} placeholder="Refund amount in ₹" style={[styles.search, styles.priceInput]} />
          <AdminButton label={saving === `refund-${intentId}` ? 'Submitting refund…' : 'Refund amount'} tone="danger" compact disabled={saving !== null || payment.status !== 'paid' || remaining <= 0 || parsePricePaise(refundAmounts[intentId] ?? (remaining / 100).toFixed(2)) === null} onPress={() => onRefund(payment)} />
          <AdminButton label={saving === `reconcile-${intentId}` ? 'Checking…' : 'Reconcile'} compact disabled={saving !== null} onPress={() => onReconcile(intentId)} />
        </View>
      </AdminPanel>;
    })}{more ? <AdminButton label={saving === 'payments' ? 'Loading…' : 'Load more payments'} disabled={Boolean(saving)} onPress={onMore} compact /> : null}</>;
}

type MenuPatch = Partial<Pick<AdminMenuItem, 'name' | 'description' | 'pricePaise' | 'available' | 'isVeg' | 'availabilityNote' | 'categoryId'>>;
type CategoryPatch = Partial<Pick<AdminCategory, 'name' | 'isActive'>>;
function Menu({ items, categories, search, setSearch, saving, onCreate, onPatch }: { items: AdminEntity<AdminMenuItem>[]; categories: AdminBootstrap['categories']; search: string; setSearch: (value: string) => void; saving: string | null; onCreate: (item: AdminMenuCreate) => void; onPatch: (item: AdminEntity<AdminMenuItem>, patch: MenuPatch) => void }) {
  return <><Title title="Menu and availability" subtitle="Add café-approved items or edit existing dishes. New items reuse their category image and start unavailable until you enable them." /><CreateMenuItem categories={categories} saving={saving === 'menu-create'} onCreate={onCreate} /><TextInput value={search} onChangeText={setSearch} placeholder="Search menu" style={styles.search} />{items.length ? items.map(item => <MenuRow key={item.id} item={item} categories={categories} saving={saving === item.id} onPatch={patch => onPatch(item, patch)} />) : <AdminPanel><AdminEmptyState title="No menu items match" detail="Try a different search." /></AdminPanel>}</>;
}
function CreateMenuItem({ categories, saving, onCreate }: { categories: AdminBootstrap['categories']; saving: boolean; onCreate: (item: AdminMenuCreate) => void }) {
  const activeCategories = categories.filter(category => category.data.isActive);
  const [name, setName] = useState(''), [description, setDescription] = useState(''), [price, setPrice] = useState('');
  const [availabilityNote, setAvailabilityNote] = useState(''), [categoryId, setCategoryId] = useState('');
  const [isVeg, setIsVeg] = useState(true), [available, setAvailable] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (!activeCategories.some(category => category.id === categoryId)) setCategoryId(activeCategories[0]?.id ?? ''); }, [categories, categoryId]);
  function submit() {
    setError('');
    const pricePaise = parsePricePaise(price);
    if (!name.trim() || !categoryId || pricePaise === null) {
      setError('Enter an item name, active category and positive price with at most two decimal places.'); return;
    }
    onCreate({ name: name.trim(), description: description.trim(), pricePaise,
      availabilityNote: availabilityNote.trim(), isVeg, available, categoryId });
  }
  return <AdminPanel><Text style={styles.bold}>Add menu item</Text><TextInput value={name} onChangeText={setName} placeholder="Item name" accessibilityLabel="New item name" style={styles.search} maxLength={200} /><TextInput value={price} onChangeText={setPrice} placeholder="Price in ₹" accessibilityLabel="New item price" keyboardType="decimal-pad" style={styles.search} /><TextInput value={description} onChangeText={setDescription} placeholder="Description" accessibilityLabel="New item description" multiline style={[styles.search, styles.description]} maxLength={2000} /><TextInput value={availabilityNote} onChangeText={setAvailabilityNote} placeholder="Availability note (optional)" style={styles.search} maxLength={500} /><Text style={styles.note}>Choose an existing active category. Its current image is reused; no image or business data is invented.</Text><View style={styles.editRow}>{activeCategories.map(category => <Pressable key={category.id} accessibilityRole="button" accessibilityState={{ selected: categoryId === category.id }} onPress={() => setCategoryId(category.id)} style={[styles.filter, categoryId === category.id && styles.filterActive]}><Text style={[styles.filterText, categoryId === category.id && styles.filterTextActive]}>{category.data.name}</Text></Pressable>)}</View><View style={styles.toggle}><Text style={styles.body}>Vegetarian</Text><Switch value={isVeg} onValueChange={setIsVeg} disabled={saving} /></View><View style={styles.toggle}><Text style={styles.body}>Available to customers</Text><Switch value={available} onValueChange={setAvailable} disabled={saving} /></View>{error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}<AdminButton label={saving ? 'Adding item…' : 'Add item'} disabled={saving || !activeCategories.length} onPress={submit} tone="primary" /></AdminPanel>;
}
function MenuRow({ item, categories, saving, onPatch }: { item: AdminEntity<AdminMenuItem>; categories: AdminBootstrap['categories']; saving: boolean; onPatch: (patch: MenuPatch) => void }) {
  const [name, setName] = useState(item.data.name), [price, setPrice] = useState(String(item.data.pricePaise / 100));
  const [description, setDescription] = useState(item.data.description), [availabilityNote, setAvailabilityNote] = useState(item.data.availabilityNote);
  const [categoryId, setCategoryId] = useState(item.data.categoryId);
  useEffect(() => { setName(item.data.name); setPrice(String(item.data.pricePaise / 100)); setDescription(item.data.description); setAvailabilityNote(item.data.availabilityNote); setCategoryId(item.data.categoryId); }, [item.data.name, item.data.pricePaise, item.data.description, item.data.availabilityNote, item.data.categoryId]);
  return <AdminPanel><TextInput value={name} onChangeText={setName} style={styles.search} accessibilityLabel={`Name for ${item.data.name}`} /><Text style={styles.note}>Item ID and photo mapping are preserved · revision {item.data.revision}</Text><View style={styles.editRow}><TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" style={[styles.search, styles.priceInput]} accessibilityLabel={`Price for ${item.data.name}`} /><AdminButton label="Save price" disabled={saving} compact onPress={() => { const value = Number(price); if (Number.isFinite(value) && value > 0) onPatch({ pricePaise: Math.round(value * 100) }); }} /><View style={styles.toggle}><Text style={styles.body}>Available</Text><Switch value={item.data.available} disabled={saving} onValueChange={available => onPatch({ available })} /></View><View style={styles.toggle}><Text style={styles.body}>Vegetarian</Text><Switch value={item.data.isVeg} disabled={saving} onValueChange={isVeg => onPatch({ isVeg })} /></View></View><TextInput value={description} onChangeText={setDescription} multiline style={[styles.search, styles.description]} placeholder="Description" /><TextInput value={availabilityNote} onChangeText={setAvailabilityNote} style={[styles.search, { marginTop: 7 }]} placeholder="Availability note" /><Text style={styles.note}>Category</Text><View style={styles.editRow}>{categories.map(category => <Pressable key={category.id} disabled={saving || !category.data.isActive} onPress={() => setCategoryId(category.id)} style={[styles.filter, categoryId === category.id && styles.filterActive]}><Text style={[styles.filterText, categoryId === category.id && styles.filterTextActive]}>{category.data.name}</Text></Pressable>)}</View><AdminButton label="Save dish details" disabled={saving || (name === item.data.name && description === item.data.description && availabilityNote === item.data.availabilityNote && categoryId === item.data.categoryId)} compact onPress={() => onPatch({ name: name.trim(), description, availabilityNote, categoryId })} /></AdminPanel>;
}

function Categories({ items, allCategories, search, setSearch, saving, onCreate, onPatch }: { items: AdminBootstrap['categories']; allCategories: AdminBootstrap['categories']; search: string; setSearch: (value: string) => void; saving: string | null; onCreate: (category: AdminCategoryCreate) => void; onPatch: (item: AdminBootstrap['categories'][number], patch: CategoryPatch) => void }) {
  return <><Title title="Categories" subtitle="Create categories using an existing shop image mapping. Deactivate categories instead of deleting referenced menu data." /><CreateCategory categories={allCategories} saving={saving === 'category-create'} onCreate={onCreate} /><TextInput value={search} onChangeText={setSearch} placeholder="Search categories" style={styles.search} />{items.length ? items.map(item => <CategoryRow key={item.id} item={item} saving={saving === item.id} onPatch={patch => onPatch(item, patch)} />) : <AdminPanel><AdminEmptyState title="No categories match" detail="Try a different search." /></AdminPanel>}</>;
}
function CreateCategory({ categories, saving, onCreate }: { categories: AdminBootstrap['categories']; saving: boolean; onCreate: (category: AdminCategoryCreate) => void }) {
  const [name, setName] = useState('');
  const [sourceId, setSourceId] = useState('');
  const sources = categories.filter(category => category.data.isActive);
  useEffect(() => { if (!sources.some(category => category.id === sourceId)) setSourceId(sources[0]?.id ?? ''); }, [categories, sourceId]);
  const source = sources.find(category => category.id === sourceId);
  return <AdminPanel><Text style={styles.bold}>Add category</Text><TextInput value={name} onChangeText={setName} placeholder="Owner-approved category name" accessibilityLabel="New category name" maxLength={120} style={styles.search} /><Text style={styles.note}>Choose an existing active image mapping. The new category starts active; its menu items must be added separately.</Text><View style={styles.editRow}>{sources.map(category => <Pressable key={category.id} disabled={saving} accessibilityRole="button" accessibilityState={{ selected: category.id === sourceId }} onPress={() => setSourceId(category.id)} style={[styles.filter, category.id === sourceId && styles.filterActive]}><Text style={[styles.filterText, category.id === sourceId && styles.filterTextActive]}>{category.data.name}</Text></Pressable>)}</View><AdminButton label={saving ? 'Adding category…' : 'Add category'} disabled={saving || !name.trim() || !source} onPress={() => source && onCreate({ name: name.trim(), imageAssetKey: source.data.imageAssetKey })} tone="primary" /></AdminPanel>;
}
function CategoryRow({ item, saving, onPatch }: { item: AdminBootstrap['categories'][number]; saving: boolean; onPatch: (patch: CategoryPatch) => void }) {
  const [name, setName] = useState(item.data.name);
  useEffect(() => { setName(item.data.name); }, [item.data.name]);
  return <AdminPanel><TextInput value={name} onChangeText={setName} style={styles.search} accessibilityLabel={`Category name ${item.data.name}`} /><View style={styles.editRow}><Text style={styles.body}>Active</Text><Switch value={item.data.isActive} disabled={saving} onValueChange={isActive => onPatch({ isActive })} /><AdminButton label="Save name" compact disabled={saving || name.trim() === item.data.name} onPress={() => onPatch({ name: name.trim() })} /></View><Text style={styles.note}>Category image and sort order are preserved.</Text></AdminPanel>;
}

function Settings({ bootstrap, saving, onToggle, onSaveLocation, onSaveZones }: { bootstrap: AdminBootstrap; saving: string | null; onToggle: (key: 'acceptsOrders' | 'deliveryEnabled', value: boolean) => void; onSaveLocation: (location: AdminBootstrap['shop']['data']['shopLocation']) => void; onSaveZones: (zones: NonNullable<AdminBootstrap['shop']['data']['deliveryZones']>) => void }) {
  const [latitude, setLatitude] = useState(bootstrap.shop.data.shopLocation ? String(bootstrap.shop.data.shopLocation.latitude) : '');
  const [longitude, setLongitude] = useState(bootstrap.shop.data.shopLocation ? String(bootstrap.shop.data.shopLocation.longitude) : '');
  const initialZones = JSON.stringify(bootstrap.shop.data.deliveryZones ?? [], null, 2);
  const [zoneJson, setZoneJson] = useState(initialZones);
  const [zoneError, setZoneError] = useState('');
  const radius = bootstrap.shop.data.deliveryRadiusMeters;
  const deliveryReady = bootstrap.shop.data.fulfillmentOptions.includes('delivery')
    && (radius ? Boolean(bootstrap.shop.data.shopLocation) : (bootstrap.shop.data.deliveryZones ?? []).some(zone => zone.isActive));
  useEffect(() => { setLatitude(bootstrap.shop.data.shopLocation ? String(bootstrap.shop.data.shopLocation.latitude) : ''); setLongitude(bootstrap.shop.data.shopLocation ? String(bootstrap.shop.data.shopLocation.longitude) : ''); }, [bootstrap.shop.data.shopLocation]);
  useEffect(() => { setZoneJson(JSON.stringify(bootstrap.shop.data.deliveryZones ?? [], null, 2)); }, [bootstrap.shop.data.deliveryZones]);
  const locationValid = latitude.trim() !== '' && longitude.trim() !== '' && Number.isFinite(Number(latitude)) && Number(latitude) >= -90 && Number(latitude) <= 90 && Number.isFinite(Number(longitude)) && Number(longitude) >= -180 && Number(longitude) <= 180;
  return <><Title title="Order availability" subtitle="Control new orders by fulfillment type." /><AdminPanel>
    <View style={styles.toggle}><View style={{ flex: 1 }}><Text style={styles.bold}>Accepting orders</Text><Text style={styles.note}>Turn off to stop all new orders. Existing orders remain active.</Text></View><Switch value={bootstrap.shop.data.acceptsOrders} disabled={saving === 'shop'} onValueChange={value => onToggle('acceptsOrders', value)} /></View>
    <View style={styles.toggle}><View style={{ flex: 1 }}><Text style={styles.bold}>Delivery</Text><Text style={styles.note}>{bootstrap.shop.data.deliveryEnabled ? 'Delivery orders are available.' : deliveryReady ? 'Delivery is off. Pickup remains available; existing delivery orders continue.' : 'Add and activate at least one complete delivery zone before enabling delivery.'}</Text></View><Switch accessibilityLabel="Delivery availability" value={bootstrap.shop.data.deliveryEnabled} disabled={saving === 'shop' || (!deliveryReady && !bootstrap.shop.data.deliveryEnabled)} onValueChange={value => onToggle('deliveryEnabled', value)} /></View>
  </AdminPanel>{radius ? <AdminPanel><Text style={styles.bold}>Delivery radius</Text><Text style={styles.note}>Orders require a drop-off pin within {radius / 1000} km of the shop. Delivery is ₹30 below ₹200 and free at ₹200 or more.</Text></AdminPanel> : <AdminPanel><Text style={styles.bold}>Delivery service zones</Text><Text style={styles.note}>Active postal-code zones control delivery coverage only. Delivery is ₹30 below ₹200 and free at ₹200 or more; pickup is free. Legacy zone fee and minimum fields do not change this pricing.</Text><TextInput value={zoneJson} onChangeText={value => { setZoneJson(value); setZoneError(''); }} multiline accessibilityLabel="Delivery zone configuration JSON" style={[styles.search, styles.description, { minHeight: 170 }]} autoCapitalize="none" autoCorrect={false} /><Text style={styles.note}>Keep each zone id, name, pincodes and isActive fields. Existing fee, threshold and minimum fields are kept for compatibility only.</Text>{zoneError ? <Text style={styles.errorText}>{zoneError}</Text> : null}<AdminButton label={saving === 'shop' ? 'Saving…' : 'Save delivery zones'} compact disabled={saving === 'shop'} onPress={() => { try { const parsed: unknown = JSON.parse(zoneJson); if (!Array.isArray(parsed)) throw new Error('Enter a JSON array of zones.'); onSaveZones(parsed as NonNullable<AdminBootstrap['shop']['data']['deliveryZones']>); } catch (cause) { setZoneError(cause instanceof Error ? cause.message : 'Invalid JSON.'); } }} /></AdminPanel>}<AdminPanel><Text style={styles.bold}>Shop map coordinates</Text><Text style={styles.note}>Enter coordinates verified by the shop owner. These appear to customers during active delivery tracking.</Text><TextInput value={latitude} onChangeText={setLatitude} keyboardType="decimal-pad" accessibilityLabel="Shop latitude" placeholder="Latitude" style={styles.search} /><TextInput value={longitude} onChangeText={setLongitude} keyboardType="decimal-pad" accessibilityLabel="Shop longitude" placeholder="Longitude" style={styles.search} /><AdminButton label={saving === 'shop' ? 'Saving…' : 'Save shop location'} compact disabled={!locationValid || saving === 'shop'} onPress={() => onSaveLocation({ latitude: Number(latitude), longitude: Number(longitude) })} /><AdminButton label="Clear shop location" compact disabled={Boolean(radius) || !bootstrap.shop.data.shopLocation || saving === 'shop'} onPress={() => onSaveLocation(null)} /></AdminPanel><AdminPanel><Text style={styles.bold}>Shop details</Text><Text style={styles.body}>{bootstrap.shop.data.name}</Text>{bootstrap.shop.data.contactEmail ? <Text style={styles.body}>{bootstrap.shop.data.contactEmail}</Text> : null}<Text style={styles.note}>Fulfillment supported: {bootstrap.shop.data.fulfillmentOptions.join(', ')}.</Text></AdminPanel></>;
}

function Title({ title, subtitle }: { title: string; subtitle: string }) { return <View style={styles.title}><Text style={styles.eyebrow}>DESI BITES · SECURE ADMIN</Text><Text style={styles.titleText}>{title}</Text><Text style={styles.muted}>{subtitle}</Text></View>; }
function Section({ title, trailing }: { title: string; trailing?: React.ReactNode }) { return <View style={styles.section}><Text style={styles.sectionTitle}>{title}</Text>{trailing}</View>; }
function message(error: unknown) { const code = (error as { code?: string })?.code; if (code === 'functions/permission-denied') return 'This signed-in account is not an active owner for this shop.'; if (code === 'functions/unauthenticated') return 'Sign in with Supabase email OTP to continue.'; return error instanceof Error ? error.message : 'Admin request failed. Refresh and retry.'; }

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background }, scroll: { flex: 1 }, content: { padding: 16, paddingBottom: 40, gap: 10 },
  header: { minHeight: 66, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: theme.card, borderBottomWidth: 1, borderColor: theme.border },
  brand: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 }, brandCopy: { flex: 1, minWidth: 0 }, brandIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' }, brandTitle: { color: theme.text, fontSize: 14, fontWeight: '900', letterSpacing: 1 }, brandSub: { color: theme.muted, fontSize: 10, marginTop: 3 },
  headerActions: { flexShrink: 0, alignItems: 'flex-end', gap: 5 }, secure: { color: '#477444', fontSize: 10, fontWeight: '700' }, exit: { flexDirection: 'row', alignItems: 'center', gap: 4 }, exitText: { color: theme.primary, fontSize: 11, fontWeight: '700' },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, backgroundColor: theme.card, borderBottomWidth: 1, borderColor: theme.border }, navScroll: { flex: 1, minWidth: 0 }, navTabs: { alignItems: 'center', gap: 4, paddingVertical: 6, paddingRight: 6 }, navItem: { minWidth: 92, minHeight: 42, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, borderRadius: 9 }, navSelected: { backgroundColor: '#F4E7D2' }, navText: { color: theme.muted, fontSize: 11, fontWeight: '600' }, navTextSelected: { color: theme.primary, fontWeight: '800' }, refresh: { width: 36, height: 42, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderColor: theme.border },
  title: { gap: 4, marginBottom: 3 }, eyebrow: { color: theme.primary, fontSize: 10, fontWeight: '900', letterSpacing: 1 }, titleText: { color: theme.text, fontSize: 22, fontWeight: '900', flexShrink: 1 }, muted: { color: theme.muted, fontSize: 12, lineHeight: 17, flexShrink: 1 }, body: { color: theme.text, fontSize: 12, lineHeight: 17, flexShrink: 1 }, bold: { color: theme.text, fontSize: 13, fontWeight: '800', flexShrink: 1 }, note: { color: theme.muted, fontSize: 11, lineHeight: 16, marginTop: 5, flexShrink: 1 }, link: { color: theme.primary, fontSize: 11, fontWeight: '800', flexShrink: 1 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 8 }, sectionTitle: { color: theme.text, fontSize: 14, fontWeight: '800', flexShrink: 1 }, orderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderWidth: 1, borderColor: theme.border, borderRadius: 12, backgroundColor: theme.card }, orderMain: { flex: 1, minWidth: 0, gap: 4 }, orderSide: { maxWidth: '44%', minWidth: 0, alignItems: 'flex-end', gap: 6 },
  filters: { gap: 6, paddingVertical: 2 }, filter: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 99, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card }, filterActive: { backgroundColor: theme.primary, borderColor: theme.primary }, filterText: { color: theme.muted, fontSize: 10 }, filterTextActive: { color: '#FFF', fontWeight: '800' }, search: { minHeight: 42, paddingHorizontal: 10, borderWidth: 1, borderColor: theme.border, borderRadius: 9, color: theme.text, backgroundColor: theme.card, fontSize: 13 }, priceInput: { width: 85 }, description: { minHeight: 58, marginTop: 8, textAlignVertical: 'top' }, editRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }, toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }, error: { padding: 10, backgroundColor: '#F5E1DD', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, actionError: { padding: 9, backgroundColor: '#F5E1DD', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }, errorText: { color: '#8B3D35', fontSize: 10, flex: 1, minWidth: 0 }, dismiss: { color: '#8B3D35', fontSize: 10, paddingLeft: 8 }, summaryRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 12, backgroundColor: theme.card, borderRadius: 10 }, detailHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 10 }, line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, paddingVertical: 7 }, historyRow: { padding: 10, borderLeftWidth: 2, borderColor: theme.primary, backgroundColor: theme.card, gap: 4 },
});

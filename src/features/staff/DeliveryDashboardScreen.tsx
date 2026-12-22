import React, { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStaff } from './StaffContext';
import { errorMessage, StaffBrand, StaffButton, StaffNotice, staffColors, staffStyles, StatusBadge } from './StaffUI';
import type { DeliveryStatus } from '../../backend/types';
import type { StaffOrder } from './staffApi.web';
import { staffPaymentStatusLabel } from './staffContracts';
import { ForegroundLocationShare } from '../location/ForegroundLocationShare';
import { NotificationSettings } from '../../components/NotificationSettings';
import { configuredCafeCoordinates, openDirectionsInMaps, type Coordinates } from '../maps/coordinates';
import { DeliveryMap } from '../maps/DeliveryMap';
import { displayOrderNumber } from '../../services/orderDisplay';

const tabs = [
  { key: 'active', label: 'My Orders' }, { key: 'history', label: 'History' }, { key: 'profile', label: 'Profile' },
] as const;
const labels: Record<DeliveryStatus, string> = { assigned: 'Assigned', accepted: 'Accepted', picked_up: 'Picked up', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' };
const action: Partial<Record<DeliveryStatus, string>> = { assigned: 'Accept Order', accepted: 'Mark Picked Up', picked_up: 'Out for Delivery', out_for_delivery: 'Mark Delivered' };

export function DeliveryDashboardScreen({ onLogout, highlightOrderId }: { onLogout: () => void; highlightOrderId?: string | null }) {
  const { account, orders, loading, error, reload, advanceOrder } = useStaff();
  const [tab, setTab] = useState<(typeof tabs)[number]['key']>('active');
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const highlighted = orders.find(order => order.id === highlightOrderId)?.data.delivery?.status;
  useEffect(() => {
    if (highlightOrderId) void reload();
  }, [highlightOrderId, reload]);
  useEffect(() => {
    if (highlighted) setTab(highlighted === 'delivered' || highlighted === 'cancelled' ? 'history' : 'active');
    // Follow an opened notification once for the active or terminal list.
  }, [highlightOrderId, highlighted === 'delivered' || highlighted === 'cancelled', Boolean(highlighted)]);
  const history = tab === 'history';
  const visible = orders.filter(order => (['delivered', 'cancelled'].includes(order.data.delivery?.status ?? '')) === history);
  const waiting = orders.filter(order => order.data.delivery?.status === 'assigned').length;
  async function advance(order: StaffOrder, cashReceived = false) {
    if (pending) return;
    setPending(order.id); setFailure(''); setNotice('');
    try { await advanceOrder(order, cashReceived); setNotice(cashReceived ? `Cash collection recorded for order ${order.id}.` : `Order ${order.id} updated.`); }
    catch (reason) { setFailure(errorMessage(reason)); }
    finally { setPending(null); }
  }
  return <SafeAreaView style={staffStyles.screen}>
    <View style={styles.header}><StaffBrand caption="DELIVERY PARTNER" /><StaffButton label="Refresh" icon="refresh" onPress={() => void reload()} /><StaffButton label="Logout" icon="log-out-outline" onPress={onLogout} disabled={pending !== null} /></View>
    <ScrollView key={tab} contentContainerStyle={staffStyles.content}>
      {tab === 'profile' ? <View style={staffStyles.card}><Text style={staffStyles.title}>Profile</Text><Text style={staffStyles.sectionTitle}>{account?.name}</Text><Text style={staffStyles.text}>{account?.email ?? account?.phone}</Text>{account?.phone&&account.email?<Text style={staffStyles.text}>{account.phone}</Text>:null}<StatusBadge label="Active delivery partner" active /><Text style={staffStyles.sectionTitle}>Delivery notifications</Text><NotificationSettings /></View> : <>
        <Text style={staffStyles.eyebrow}>SERVER VERIFIED DELIVERY ACCESS</Text><Text style={staffStyles.title}>{history ? 'Delivery history' : `Welcome, ${account?.name ?? 'Delivery Partner'}`}</Text>
        {error || failure ? <StaffNotice message={failure || error || ''} error /> : null}{notice ? <StaffNotice message={notice} /> : null}
        {!history && waiting > 0 ? <StaffNotice message={waiting === 1 ? 'A delivery is assigned to you. Open it below to accept.' : `${waiting} deliveries are waiting for you to accept.`} /> : null}
        {visible.length ? visible.map(order => <OrderCard key={order.id} order={order} uid={account?.uid ?? ''} pending={pending} highlightedOrderId={highlightOrderId} shopLocation={account?.shopLocation}
          onRouteError={() => setFailure('Navigation could not be opened.')} onAdvance={cashReceived => void advance(order, cashReceived)} />)
          : loading || error ? null
            : <View style={staffStyles.card}><Text style={staffStyles.sectionTitle}>{history ? 'No completed deliveries yet' : 'No orders assigned right now'}</Text><Text style={staffStyles.muted}>Orders assigned to your account will appear here.</Text></View>}
      </>}
    </ScrollView>
    <View style={styles.navigation}>{tabs.map(item => <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: tab === item.key }} onPress={() => setTab(item.key)} style={[styles.navItem, tab === item.key && styles.selected]}><Text style={styles.navText}>{item.label}</Text></Pressable>)}</View>
  </SafeAreaView>;
}
function OrderCard({ order, uid, pending, highlightedOrderId, shopLocation, onAdvance, onRouteError }: { order: StaffOrder; uid: string; pending: string | null; highlightedOrderId?: string | null; shopLocation?: Coordinates | null; onAdvance: (cashReceived?: boolean) => void; onRouteError: () => void }) {
  const delivery = order.data.delivery;
  if (!delivery) return null;
  const codCashDue = order.data.payment.method === 'cash_on_delivery' && order.data.payment.status === 'unpaid';
  const place = order.data.addressSnapshot;
  const approachingPickup = delivery.status === 'assigned' || delivery.status === 'accepted';
  const delivering = delivery.status === 'picked_up' || delivery.status === 'out_for_delivery';
  const pickup = approachingPickup ? shopLocation ?? configuredCafeCoordinates() : undefined;
  const point = pickup ?? (delivering ? order.destination : undefined);
  const address = delivering && place ? `${place.addressLine}, ${place.area} ${place.pincode}` : undefined;
  const canOpenRoute = Boolean(point || address?.trim());
  async function openDirections() {
    if (!canOpenRoute) return;
    const platform = Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'web';
    const opened = await openDirectionsInMaps(platform, point, address, url => Linking.openURL(url));
    if (!opened) onRouteError();
  }
  function requestAdvance() {
    if (!(codCashDue && delivery?.status === 'out_for_delivery')) { onAdvance(false); return; }
    const amount = `₹${(order.data.totalPaise / 100).toFixed(2)}`;
    const confirm = () => onAdvance(true);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Confirm that you collected ${amount} in cash from the customer?`)) confirm();
    } else Alert.alert('Confirm cash collection', `Confirm that you collected ${amount} in cash from the customer?`, [
      { text: 'Not yet', style: 'cancel' }, { text: 'Cash received', onPress: confirm },
    ]);
  }
  return <View style={[staffStyles.card, order.id === highlightedOrderId && styles.highlighted]}>
    <View style={[staffStyles.row, styles.spread]}><Text style={staffStyles.sectionTitle}>Order #{displayOrderNumber(order.data.dailyOrderNumber, order.id)}</Text><StatusBadge label={labels[delivery.status]} active={delivery.status === 'delivered'} /></View>
    <View style={styles.block}><Text style={staffStyles.label}>{order.customer?.displayName ?? 'Customer'}</Text><Text style={staffStyles.text}>{order.customer?.phoneNumber ?? 'Phone unavailable'}</Text>
      <Text style={staffStyles.text}>{place ? `${place.addressLine}, ${place.area} ${place.pincode}` : 'Delivery address unavailable'}</Text>{place?.phoneNumber ? <Text style={staffStyles.text}>Delivery contact: {place.phoneNumber}</Text> : null}</View>
    <View style={styles.block}>{order.data.items.map((item, index) => <Text key={`${item.menuItemId}-${index}`} style={staffStyles.text}>{item.quantity} × {item.nameSnapshot}</Text>)}</View>
    {point ? <DeliveryMap point={point} label={pickup ? 'Restaurant pickup map' : 'Customer drop-off map'} /> : null}
    {canOpenRoute ? <StaffButton label="Open in navigation app" onPress={() => void openDirections()} /> : null}
    <View style={[staffStyles.row, styles.spread]}><Text style={staffStyles.label}>₹{(order.data.totalPaise / 100).toFixed(2)} · {codCashDue ? 'Cash due' : order.data.payment.method === 'cash_on_delivery' ? 'Cash collected' : staffPaymentStatusLabel(order.data.payment.status)}</Text>{action[delivery.status] ? <StaffButton primary label={codCashDue && delivery.status === 'out_for_delivery' ? 'Collect cash & complete' : action[delivery.status]!} onPress={requestAdvance} busy={pending === order.id} disabled={pending !== null} /> : null}</View>
    {['picked_up', 'out_for_delivery'].includes(delivery.status) ? <ForegroundLocationShare uid={uid} orderId={order.id} kind="delivery" /> : null}
  </View>;
}
const styles = StyleSheet.create({
  header: { backgroundColor: staffColors.ivory, borderBottomColor: staffColors.beige, borderBottomWidth: 1, padding: 12, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  highlighted: { borderWidth: 2, borderColor: staffColors.burgundy },
  block: { gap: 5 }, spread: { justifyContent: 'space-between' }, navigation: { flexDirection: 'row', gap: 5, padding: 8, backgroundColor: staffColors.ivory, borderTopWidth: 1, borderTopColor: staffColors.beige },
  navItem: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12 }, selected: { backgroundColor: staffColors.peach }, navText: { color: staffColors.burgundy, fontSize: 13, fontWeight: '700' },
});

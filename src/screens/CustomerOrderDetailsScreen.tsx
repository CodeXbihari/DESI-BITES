import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View, StyleSheet, Platform, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { homeTheme } from '../theme/homeTheme';
import { useCustomerOrders } from '../context/CustomerOrdersContext';
import { ForegroundLocationShare } from '../features/location/ForegroundLocationShare';
import { LocationMap } from '../features/location/LocationMap';
import type { LocationMarker } from '../features/location/LocationMap.types';
import type { GeoLocation } from '../backend/types';
import { openDirectionsInMaps } from '../features/maps/coordinates';
import { displayOrderNumber } from '../services/orderDisplay';
import { readMapplsBikeRoute, type RoadRoute } from '../features/maps/mapplsRoute';

export function CustomerOrderDetailsScreen({ orderId, confirmation = false, onBack, onHistory, onDetails }: {
  orderId: string; confirmation?: boolean; onBack: () => void; onHistory: () => void; onDetails?: () => void;
}) {
  const orders = useCustomerOrders();
  const [tracking, setTracking] = useState<{ location: { latitude: number; longitude: number; stale: boolean; updatedAt: { seconds: number; nanoseconds: number } } | null; shopLocation: GeoLocation | null } | null>(null);
  const [trackingInterrupted, setTrackingInterrupted] = useState(false);
  const [roadRoute, setRoadRoute] = useState<RoadRoute | null>(null);
  const [routeError, setRouteError] = useState('');
  const lastRouteAt = useRef(0);
  const routeRequest = useRef<AbortController | null>(null);
  const [mapsError, setMapsError] = useState('');
  useEffect(() => { void orders.loadOrder(orderId); }, [orderId, orders.loadOrder]);
  useEffect(() => {
    if (!orders.enabled) return;
    const timer = setInterval(() => { void orders.loadOrder(orderId); }, 15_000);
    return () => clearInterval(timer);
  }, [orderId, orders.enabled, orders.loadOrder]);
  const order = orders.detailId === orderId ? orders.detail : null;
  const destination = order?.data.addressSnapshot;
  const destinationPoint = destination?.latitude != null && destination.longitude != null
    ? { latitude: destination.latitude, longitude: destination.longitude } : null;
  useEffect(() => {
    setRoadRoute(null); lastRouteAt.current = 0;
    return () => { routeRequest.current?.abort(); routeRequest.current = null; };
  }, [orderId]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !process.env.EXPO_PUBLIC_MAPPLS_WEB_STATIC_KEY || !destinationPoint || !tracking?.location || trackingInterrupted) return;
    if (Date.now() - lastRouteAt.current < 30_000) return;
    lastRouteAt.current = Date.now();
    routeRequest.current?.abort();
    const controller = new AbortController();
    routeRequest.current = controller;
    void readMapplsBikeRoute(tracking.location, destinationPoint, controller.signal).then(route => {
      if (!controller.signal.aborted) { setRoadRoute(route); setRouteError(''); }
    }).catch(() => { if (!controller.signal.aborted) setRouteError('Road route temporarily unavailable.'); });
  }, [orderId, destinationPoint?.latitude, destinationPoint?.longitude, tracking?.location?.latitude, tracking?.location?.longitude, trackingInterrupted]);
  const trackingCustomerUid = order?.data.fulfillment === 'delivery'
    && !['rejected', 'cancelled', 'completed'].includes(order.data.status)
    ? order.data.customerUid : undefined;
  useEffect(() => {
    setTracking(null);
    if (!trackingCustomerUid) return;
    let alive = true;
    let refreshing = false;
    let api: ReturnType<typeof import('../features/location/locationApi.web').createLocationApi> | undefined;
    let unsubscribe: (() => void) | undefined;
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        if (!api) {
          const module = Platform.OS === 'web' ? await import('../features/location/locationApi.web') : await import('../features/location/locationApi.native');
          if (!alive) return;
          api = module.createLocationApi(trackingCustomerUid);
          unsubscribe = api.subscribe?.(() => { void refresh(); });
        }
        const result = await api.delivery(orderId);
        if (alive) { setTracking({ location: result.location, shopLocation: result.shopLocation }); setTrackingInterrupted(false); }
      } catch {
        if (alive) setTrackingInterrupted(true);
      } finally {
        refreshing = false;
      }
    };
    void refresh(); const timer = setInterval(() => { void refresh(); }, 5_000);
    return () => { alive = false; unsubscribe?.(); clearInterval(timer); };
  }, [trackingCustomerUid, orderId]);
  const trackingMarkers: LocationMarker[] = [
    ...(order?.data.addressSnapshot?.latitude != null && order.data.addressSnapshot.longitude != null
      ? [{ id: 'customer-destination', latitude: order.data.addressSnapshot.latitude, longitude: order.data.addressSnapshot.longitude, title: 'Your confirmed delivery entrance' }] : []),
    ...(tracking?.shopLocation ? [{ id: 'shop', ...tracking.shopLocation, title: 'Desi Bites shop' }] : []),
    ...(tracking?.location ? [{ id: 'delivery-partner', latitude: tracking.location.latitude, longitude: tracking.location.longitude,
      title: tracking.location.stale ? 'Delivery partner · STALE' : 'Assigned delivery partner', detail: `Updated ${new Date(tracking.location.updatedAt.seconds * 1000).toLocaleString()}` }] : []),
  ];
  const steps = ['placed', 'accepted', 'preparing', 'packed', 'food_ready', 'completed'] as const;
  const activeStep = order && steps.includes(order.data.status as typeof steps[number]) ? steps.indexOf(order.data.status as typeof steps[number]) : -1;
  const orderDidNotProceed = order?.data.status === 'rejected' || order?.data.status === 'cancelled';
  const statusLabel = (status: string) => status.replaceAll('_', ' ').replace(/^./, value => value.toUpperCase());
  const updatedSeconds = order?.data.updatedAt?.seconds;
  return <ScrollView style={styles.screen} contentContainerStyle={styles.page}>
    <View style={styles.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to Orders" onPress={onBack} style={styles.back}>
        <Ionicons name="arrow-back" color={homeTheme.primary} size={24} />
      </TouchableOpacity>
      <Text accessibilityRole="header" style={styles.title}>{confirmation ? 'Order placed' : 'Track your order'}</Text>
    </View>
    <Text selectable>Order #{order ? displayOrderNumber(order.data.dailyOrderNumber, order.id) : orderId}</Text>
    {!orders.enabled && <Text accessibilityRole="alert">{orders.error}</Text>}
    {orders.enabled && !order && (orders.detailId !== orderId || orders.detailLoading) && <Text>Loading order…</Text>}
    {!!orders.detailError && <View><Text accessibilityRole="alert">{orders.detailError}</Text>
      <TouchableOpacity accessibilityRole="button" onPress={() => { void orders.loadOrder(orderId); }}><Text>Retry order</Text></TouchableOpacity></View>}
    {order && <View style={styles.card}>
      <View style={styles.statusHeader}><Text style={styles.statusTitle}>Order status</Text><Text style={styles.statusValue}>{statusLabel(order.data.status)}</Text></View>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: steps.length - 1, now: Math.max(activeStep, 0) }} style={styles.progressTrack}>
        {steps.map((step, index) => <View key={step} style={styles.progressStep}>
          <View style={[styles.progressDot, index <= activeStep && styles.progressDotDone]} />
          <Text style={[styles.progressLabel, index === activeStep && styles.progressLabelActive]}>{statusLabel(step)}</Text>
        </View>)}
      </View>
      {orderDidNotProceed ? <Text style={styles.stale}>This order did not proceed to completion. Contact the café if you need help.</Text> : null}
      <View style={styles.refreshRow}><Text style={styles.refreshHint}>{orders.detailLoading ? 'Checking for updates…' : updatedSeconds ? `Updated ${new Date(updatedSeconds * 1000).toLocaleTimeString()}` : 'Status is up to date'}</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => { void orders.loadOrder(orderId); }}><Text style={styles.refreshAction}>Refresh status</Text></TouchableOpacity></View>
      <Text>Payment method: {order.data.payment.method === 'cash_on_delivery' ? 'Cash on delivery' : 'Razorpay'}</Text>
      <Text>Payment status: {order.data.payment.method === 'cash_on_delivery'
        ? order.data.payment.status === 'paid' ? 'Cash collected' : 'Cash due at delivery'
        : statusLabel(order.data.payment.status)}</Text>
      {order.data.payment.status === 'unpaid' && order.data.payment.method !== 'cash_on_delivery' && <Text>No payment has been collected.</Text>}
      {order.data.payment.cashCollectedAt && <Text>Cash collected: {new Date(order.data.payment.cashCollectedAt.seconds * 1000).toLocaleString()}</Text>}
      {order.data.delivery ? <View style={styles.deliveryCard}><Text style={styles.statusTitle}>Delivery status</Text><Text style={styles.statusValue}>{statusLabel(order.data.delivery.status)}</Text></View> : null}
      <Text>{order.data.fulfillment === 'pickup' ? 'Pickup' : 'Delivery'}</Text>
      {order.data.fulfillment === 'pickup' ? <Text>{order.data.pickupStatus === 'collected' ? 'Collected' : order.data.pickupStatus === 'cancelled' ? 'Pickup cancelled' : 'Awaiting collection'} · Expected: {order.data.estimatedPickupAt ? new Date(order.data.estimatedPickupAt.seconds * 1000).toLocaleString() : 'Not provided'}</Text> : null}
      {order.data.addressSnapshot && <><Text>{order.data.addressSnapshot.addressLine}, {order.data.addressSnapshot.area} – {order.data.addressSnapshot.pincode}</Text>{order.data.addressSnapshot.phoneNumber ? <Text>Delivery contact: {order.data.addressSnapshot.phoneNumber}</Text> : null}</>}
      {order.data.items.map(item => <Text key={item.menuItemId}>{item.quantity} × {item.nameSnapshot} · ₹{(item.lineTotalPaise / 100).toFixed(2)}</Text>)}
      <Text style={styles.title}>Total: ₹{(order.data.totalPaise / 100).toFixed(2)}</Text>
    </View>}
    {trackingCustomerUid ? <View style={styles.card}>
      <Text style={styles.statusTitle}>Delivery tracking</Text>
      <LocationMap markers={trackingMarkers} routePath={roadRoute?.path} height={300} emptyMessage="Shop coordinates and partner GPS are not available yet." />
      {!tracking?.shopLocation ? <Text style={styles.muted}>The shop has not configured map coordinates.</Text> : null}
      {tracking?.location ? <Text style={tracking.location.stale || trackingInterrupted ? styles.stale : styles.muted}>{tracking.location.stale || trackingInterrupted ? 'LAST KNOWN PARTNER LOCATION' : 'Partner location'} · last update {new Date(tracking.location.updatedAt.seconds * 1000).toLocaleString()}</Text> : <Text style={styles.muted}>Live location appears after the agent marks the order picked up and taps “Share live location”.</Text>}
      {trackingInterrupted ? <Text accessibilityRole="alert" style={styles.stale}>Tracking connection interrupted. Retrying automatically.</Text> : null}
      {tracking?.location ? <TouchableOpacity accessibilityRole="button" onPress={() => {
        setMapsError('');
        const platform = Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'web';
        void openDirectionsInMaps(platform, tracking.location!, undefined, url => Linking.openURL(url)).then(opened => {
          if (!opened) setMapsError('Could not open a maps app. The last shared rider location is still shown above.');
        });
      }}><Text style={styles.mapAction}>Open latest rider location in Maps</Text></TouchableOpacity> : null}
      {!!mapsError && <Text accessibilityRole="alert" style={styles.stale}>{mapsError}</Text>}
      {roadRoute ? <Text style={styles.muted}>Road distance: {(roadRoute.distanceM / 1000).toFixed(1)} km · estimated bike travel: {Math.max(1, Math.ceil(roadRoute.durationSeconds / 60))} min · calculated {new Date(roadRoute.updatedAt).toLocaleTimeString()}</Text>
        : <Text style={styles.muted}>{routeError || 'Road route and ETA will appear when the delivery partner shares a location.'}</Text>}
    </View> : null}
    {order?.data.fulfillment === 'pickup' && !['collected', 'cancelled'].includes(order.data.pickupStatus ?? 'awaiting_collection') ? <ForegroundLocationShare uid={order.data.customerUid} orderId={orderId} kind="pickup" estimatedPickupAt={order.data.estimatedPickupAt} /> : null}
    {!!onDetails && <TouchableOpacity accessibilityRole="button" onPress={onDetails}><Text>View order details</Text></TouchableOpacity>}
    <TouchableOpacity accessibilityRole="button" onPress={onHistory}><Text>View order history</Text></TouchableOpacity>
  </ScrollView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: homeTheme.background },
  page: { padding: 24, gap: 18 },
  header: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  back: { padding: 8, minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 22, fontWeight: '700', color: homeTheme.text },
  card: { padding: 18, gap: 12, backgroundColor: homeTheme.card, borderRadius: 12, borderWidth: 1, borderColor: homeTheme.border },
  statusHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusTitle: { fontSize: 16, fontWeight: '700' }, statusValue: { fontWeight: '800', color: '#8B451E', textTransform: 'capitalize' },
  progressTrack: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  progressStep: { flex: 1, alignItems: 'center', gap: 6 }, progressDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#D6C7B4' },
  progressDotDone: { backgroundColor: '#477444' }, progressLabel: { fontSize: 9, color: '#75685B', textAlign: 'center', textTransform: 'capitalize' },
  progressLabelActive: { fontWeight: '800', color: '#477444' },
  refreshRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  deliveryCard: { padding: 10, borderRadius: 8, backgroundColor: '#E6F0E2', gap: 5 },
  muted: { color: '#75685B', fontSize: 12 }, stale: { color: '#A24724', fontSize: 12, fontWeight: '800' },
  refreshHint: { color: '#75685B', fontSize: 11 }, refreshAction: { color: '#8B451E', fontSize: 12, fontWeight: '700' },
  mapAction: { color: homeTheme.primary, fontWeight: '800', paddingVertical: 8 },
});

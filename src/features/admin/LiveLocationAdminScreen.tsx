import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { AdminPanel, AdminButton } from './components/AdminUI';
import { LocationMap } from '../location/LocationMap';
import type { LocationMarker } from '../location/LocationMap.types';
import type { LocationShare } from '../location/locationContracts';

export function LiveLocationAdminScreen({ uid }: { uid: string }) {
  const [deliveries, setDeliveries] = useState<LocationShare[]>([]), [pickups, setPickups] = useState<LocationShare[]>([]);
  const [busy, setBusy] = useState(true), [error, setError] = useState(''), [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(async (active: () => boolean) => {
    try {
      const module = Platform.OS === 'web' ? await import('../location/locationApi.web') : await import('../location/locationApi.native');
      const api = module.createLocationApi(uid);
      const [deliveryRows, pickupRows] = await Promise.all([api.list('delivery'), api.list('pickup')]);
      if (!active()) return;
      setDeliveries(deliveryRows); setPickups(pickupRows); setError('');
    } catch (cause) { if (active()) setError(cause instanceof Error ? cause.message : 'Live locations could not be loaded.'); }
    finally { if (active()) setBusy(false); }
  }, [uid]);
  useEffect(() => {
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    const active = () => alive;
    void refresh(active);
    void (Platform.OS === 'web' ? import('../location/locationApi.web') : import('../location/locationApi.native')).then(module => {
      if (active()) unsubscribe = module.createLocationApi(uid).subscribe?.(() => { void refresh(active); });
    }).catch(() => { /* Timed refresh still reads the live backend. */ });
    const timer = setInterval(() => { void refresh(active); }, 15_000);
    return () => { alive = false; unsubscribe?.(); clearInterval(timer); };
  }, [refresh, reloadKey, uid]);
  const deliveryMarkers: LocationMarker[] = deliveries.flatMap(row => row.location ? [{ id: row.orderId, latitude: row.location.latitude, longitude: row.location.longitude,
    title: `${row.stale ? 'STALE ' : ''}Delivery partner · #${row.orderId}`, detail: `Updated ${clock(row.updatedAt)}` }] : []);
  const pickupMarkers: LocationMarker[] = pickups.flatMap(row => row.location ? [{ id: row.orderId, latitude: row.location.latitude, longitude: row.location.longitude,
    title: `${row.stale ? 'STALE ' : ''}Pickup customer · #${row.orderId}`, detail: `Updated ${clock(row.updatedAt)}` }] : []);
  return <View style={styles.root}>
    <View style={styles.header}><Text style={styles.title}>Active Deliveries</Text><AdminButton compact label="Refresh" onPress={() => { setBusy(true); setReloadKey(value => value + 1); }} /></View>
    {busy && !deliveries.length && !pickups.length ? <ActivityIndicator /> : null}
    {error ? <AdminPanel><Text accessibilityRole="alert" style={styles.error}>{error}</Text><AdminButton compact label="Retry" onPress={() => { setBusy(true); setReloadKey(value => value + 1); }} /></AdminPanel> : null}
    <LocationMap markers={deliveryMarkers} emptyMessage="No current delivery partner locations to show." />
    {deliveries.length ? deliveries.map(row => <AdminPanel key={`delivery-${row.orderId}`}>
      <Text style={styles.label}>Delivery #{row.orderId} · {title(row.deliveryStatus ?? row.status)}</Text>
      <Text style={styles.body}>{row.destination ? `${row.destination.addressLine}, ${row.destination.area}, ${row.destination.city} ${row.destination.pincode}` : 'Delivery destination unavailable.'}</Text>
      {row.location ? <Text style={row.stale ? styles.stale : styles.body}>{row.stale ? 'STALE LOCATION' : 'Partner location'} · last update {clock(row.updatedAt)}</Text> : <Text style={styles.stale}>No current partner location shared.</Text>}
    </AdminPanel>) : <Text style={styles.body}>No active deliveries.</Text>}

    <Text style={[styles.title, styles.sectionTitle]}>Expected Pickups</Text>
    <Text style={styles.body}>Pickup customers appear on the map only while they have an active, consented location session. Collection time alone never marks an order collected.</Text>
    <LocationMap markers={pickupMarkers} emptyMessage="No opted-in pickup customers have a current location." />
    {pickups.length ? pickups.map(row => <AdminPanel key={`pickup-${row.orderId}`}>
      <Text style={styles.label}>Pickup #{row.orderId}</Text>
      <Text style={styles.body}>Order status: {title(row.status)} · {title(row.pickupStatus ?? 'awaiting_collection')}</Text>
      <Text style={styles.body}>Expected collection: {row.estimatedPickupAt ? clock(row.estimatedPickupAt) : 'Not provided'}</Text>
      <Text style={row.location && row.stale ? styles.stale : styles.body}>{row.location ? `${row.stale ? 'STALE LOCATION' : 'Live location'} · last update ${clock(row.updatedAt)}` : row.active ? 'Location sharing is active; waiting for a GPS reading.' : 'Customer has not opted in to location sharing.'}</Text>
    </AdminPanel>) : <Text style={styles.body}>No active expected pickups.</Text>}
    <Text style={styles.footnote}>Location access is server limited to active owner membership. Delivery destinations are shown as their saved address; no address is sent to a third-party geocoder.</Text>
  </View>;
}
function title(value: string) { return value.replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase()); }
function clock(value: { seconds: number; nanoseconds: number } | null) { return value ? new Date(value.seconds * 1000).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Unavailable'; }
const styles = StyleSheet.create({ root: { gap: 10 }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, title: { fontSize: 20, fontWeight: '800', color: '#4B241E' }, sectionTitle: { marginTop: 16 }, label: { fontWeight: '800', color: '#4B241E' }, body: { color: '#5C433B' }, stale: { color: '#A24724', fontWeight: '800' }, error: { color: '#A24724' }, footnote: { fontSize: 12, color: '#74625B' } });

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import type { Fulfillment } from '../../backend/types';
import { LOCATION_MAP_PROVIDER_NOTICE } from './locationContracts';

type LocationApi = ReturnType<typeof import('./locationApi.web').createLocationApi>;
export function ForegroundLocationShare({ uid, orderId, kind, enabled = true, estimatedPickupAt }: {
  uid: string; orderId: string; kind: Fulfillment; enabled?: boolean; estimatedPickupAt?: { seconds: number; nanoseconds: number };
}) {
  const api = useRef<LocationApi | null>(null), subscription = useRef<Location.LocationSubscription | null>(null);
  const active = useRef(false), watching = useRef(false), [shared, setShared] = useState(false), [running, setRunning] = useState(false), [working, setWorking] = useState(false), [message, setMessage] = useState('');
  const stopLocal = useCallback(() => { subscription.current?.remove(); subscription.current = null; watching.current = false; setRunning(false); }, []);
  const stop = useCallback(async () => {
    stopLocal();
    try { if (active.current && api.current) await api.current.stop(orderId, kind); }
    catch { /* Server also expires sessions and refuses stale updates. */ }
    active.current = false; setShared(false); setMessage('Location sharing stopped.');
  }, [kind, orderId, stopLocal]);
  const watch = useCallback(async () => {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) { setMessage('Location permission was not granted. Nothing was shared.'); return; }
    const module = Platform.OS === 'android' ? await import('./locationApi.native') : await import('./locationApi.web');
    api.current ??= module.createLocationApi(uid);
    if (!active.current) {
      await api.current.start(orderId, kind, true, estimatedPickupAt);
      active.current = true; setShared(true);
    }
    try {
      subscription.current = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 8_000, distanceInterval: 10 }, position => {
        const currentApi = api.current;
        if (!currentApi || !active.current) return;
        if (position.coords.accuracy == null) { setMessage('GPS accuracy is unavailable. Waiting for a usable reading.'); return; }
        void currentApi.update(orderId, kind, { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracyM: position.coords.accuracy })
          .catch(() => setMessage('Location update paused. Resume sharing to retry.'));
      });
      watching.current = true; setRunning(true); setMessage('Sharing your current location while this screen is open.');
    } catch (error) {
      if (active.current) await api.current.stop(orderId, kind).catch(() => {});
      active.current = false; setShared(false);
      throw error;
    }
  }, [estimatedPickupAt?.nanoseconds, estimatedPickupAt?.seconds, kind, orderId, uid]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const module = Platform.OS === 'android' ? await import('./locationApi.native') : await import('./locationApi.web');
        if (!alive) return;
        api.current = module.createLocationApi(uid);
        const session = await api.current.mine(orderId, kind);
        if (!alive) return;
        active.current = session.active; setShared(session.active);
        if (session.active) setMessage('An active session exists. Resume location updates or stop sharing.');
      } catch { if (alive) setMessage('Location sharing is unavailable for this order.'); }
    })();
    const appState = AppState.addEventListener('change', state => { if (state !== 'active' && active.current) void stop(); });
    return () => { alive = false; appState.remove(); subscription.current?.remove(); subscription.current = null; watching.current = false; if (active.current && api.current) void api.current.stop(orderId, kind).catch(() => {}); active.current = false; };
  }, [kind, orderId, stop, stopLocal, uid]);

  async function begin() {
    if (!enabled || working || watching.current) return;
    setWorking(true); setMessage('');
    try { await watch(); }
    catch { setMessage('Location could not be read. Check permission and GPS, then retry.'); }
    finally { setWorking(false); }
  }
  return <View style={styles.card}>
    <Text style={styles.title}>{kind === 'pickup' ? 'Optional pickup location sharing' : 'Delivery location sharing'}</Text>
    <Text style={styles.body}>{kind === 'pickup'
      ? 'If you choose to share, the shop owner can see your current location while this pickup order is active. Sharing ends when you stop it, the pickup is collected or cancelled, or the 90-second session expires.'
      : 'Your current location is shared with the customer who owns this delivery and the shop owner while this assigned delivery is active. Sharing starts only after pickup and ends when stopped, delivered, reassigned, revoked, or expired.'}</Text>
    <Text style={styles.body}>{LOCATION_MAP_PROVIDER_NOTICE}</Text>
    {estimatedPickupAt ? <Text style={styles.body}>Expected collection: {new Date(estimatedPickupAt.seconds * 1000).toLocaleString()}</Text> : null}
    {message ? <Text accessibilityRole="status" style={styles.message}>{message}</Text> : null}
    <View style={styles.actions}>
      {!watching.current ? <Pressable accessibilityRole="button" disabled={!enabled || working} onPress={() => void begin()} style={styles.button}><Text style={styles.buttonText}>{working ? 'Requesting permission…' : shared ? 'Resume location sharing' : kind === 'pickup' ? 'I agree — share my location' : 'Share live location'}</Text></Pressable> : null}
      {shared || watching.current ? <Pressable accessibilityRole="button" disabled={working} onPress={() => { setWorking(true); void stop().finally(() => setWorking(false)); }} style={styles.stop}><Text style={styles.stopText}>Stop sharing</Text></Pressable> : null}
    </View>
  </View>;
}
const styles = StyleSheet.create({ card: { padding: 14, borderRadius: 14, borderWidth: 1, borderColor: '#E6D5BB', backgroundColor: '#FFFAF1', gap: 9 }, title: { color: '#4B241E', fontSize: 16, fontWeight: '800' }, body: { color: '#5C433B', fontSize: 13, lineHeight: 18 }, message: { color: '#76513F', fontSize: 12 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, button: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: '#7A2029', alignItems: 'center', justifyContent: 'center' }, buttonText: { color: '#FFF5E7', fontWeight: '700' }, stop: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: '#7A2029', alignItems: 'center', justifyContent: 'center' }, stopText: { color: '#7A2029', fontWeight: '700' } });

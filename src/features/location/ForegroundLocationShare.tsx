import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import type { Fulfillment } from '../../backend/types';
import { LOCATION_MAP_PROVIDER_NOTICE } from './locationContracts';
import { canUseDeliveryLocationService, startDeliveryLocationService, stopDeliveryLocationService } from './deliveryLocationService';

type LocationApi = ReturnType<typeof import('./locationApi.web').createLocationApi>;
export function ForegroundLocationShare({ uid, orderId, kind, enabled = true, estimatedPickupAt }: {
  uid: string; orderId: string; kind: Fulfillment; enabled?: boolean; estimatedPickupAt?: { seconds: number; nanoseconds: number };
}) {
  const api = useRef<LocationApi | null>(null), subscription = useRef<Location.LocationSubscription | null>(null);
  const generation = useRef(0), active = useRef(false), updating = useRef(false), background = useRef(false);
  const lastSent = useRef<{ latitude: number; longitude: number; timestamp: number } | null>(null);
  const canShareDuringNavigation = kind === 'delivery' && canUseDeliveryLocationService;
  const [shared, setShared] = useState(false), [running, setRunning] = useState(false), [working, setWorking] = useState(false), [message, setMessage] = useState('');
  const [backgroundUnavailable, setBackgroundUnavailable] = useState(false);
  const stop = useCallback(async () => {
    const current = ++generation.current;
    subscription.current?.remove(); subscription.current = null; setRunning(false);
    const wasActive = active.current;
    active.current = false; setShared(false);
    try {
      const stopped = background.current ? await stopDeliveryLocationService(uid, orderId) : false;
      if (!stopped && wasActive && api.current) await api.current.stop(orderId, kind);
    }
    catch { /* Server also expires sessions and refuses stale updates. */ }
    background.current = false;
    if (generation.current === current) setMessage('Location sharing stopped.');
  }, [kind, orderId, uid]);
  const requestBackgroundAccess = useCallback(async () => {
    if (!canShareDuringNavigation || Platform.OS !== 'android') return false;
    const current = await Location.getBackgroundPermissionsAsync();
    if (current.granted) return true;
    const proceed = await new Promise<boolean>(resolve => {
      let resolved = false;
      const finish = (value: boolean) => { if (resolved) return; resolved = true; resolve(value); };
      Alert.alert(
        'Keep delivery updates active in Maps?',
        'Android needs background location access so Desi Bites can share your position with this order’s customer and shop owner while you use Mappls. Sharing remains limited to this active delivery and can be stopped here.',
        [
          { text: 'Not now', style: 'cancel', onPress: () => finish(false) },
          { text: 'Continue', onPress: () => finish(true) },
        ],
        { cancelable: true, onDismiss: () => finish(false) },
      );
    });
    if (!proceed) return false;
    const permission = await Location.requestBackgroundPermissionsAsync();
    return permission.granted;
  }, [canShareDuringNavigation]);
  const watch = useCallback(async () => {
    const current = ++generation.current;
    const permission = await Location.requestForegroundPermissionsAsync();
    if (generation.current !== current) return;
    if (!permission.granted) { setMessage('Location permission was not granted. Nothing was shared.'); return; }
    if (!await Location.hasServicesEnabledAsync()) {
      if (generation.current === current) setMessage('Turn on location services and try sharing again.');
      return;
    }
    const backgroundPermission = await requestBackgroundAccess();
    if (generation.current !== current) return;
    setBackgroundUnavailable(canShareDuringNavigation && !backgroundPermission);
    const module = Platform.OS === 'web' ? await import('./locationApi.web') : await import('./locationApi.native');
    if (generation.current !== current) return;
    const client = api.current ??= module.createLocationApi(uid);
    if (!active.current) {
      await client.start(orderId, kind, true, estimatedPickupAt);
      if (generation.current !== current) { await client.stop(orderId, kind).catch(() => {}); return; }
      active.current = true; setShared(true);
    }
    try {
      if (canShareDuringNavigation && backgroundPermission) {
        await startDeliveryLocationService(uid, orderId);
        if (generation.current !== current) { await stopDeliveryLocationService(uid, orderId).catch(() => {}); return; }
        background.current = true;
        setRunning(true);
        setMessage('Sharing continues while you use navigation. Stop it here or complete the delivery.');
        return;
      }
      const watcher = await Location.watchPositionAsync({ accuracy: kind === 'delivery' ? Location.Accuracy.High : Location.Accuracy.Balanced, timeInterval: kind === 'delivery' ? 5_000 : 8_000, distanceInterval: kind === 'delivery' ? 5 : 10 }, position => {
        if (generation.current !== current || !active.current || updating.current) return;
        const { latitude, longitude, accuracy } = position.coords;
        if (accuracy == null || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100) {
          setMessage('Waiting for a more accurate location. Move outdoors if you can.');
          return;
        }
        const previous = lastSent.current;
        if (previous && (position.timestamp <= previous.timestamp || position.timestamp - previous.timestamp < 3_000)) return;
        if (previous) {
          const latRadians = latitude * Math.PI / 180, previousRadians = previous.latitude * Math.PI / 180;
          const latDelta = (latitude - previous.latitude) * Math.PI / 180;
          const longitudeDelta = (longitude - previous.longitude) * Math.PI / 180;
          const arc = Math.sin(latDelta / 2) ** 2 + Math.cos(latRadians) * Math.cos(previousRadians) * Math.sin(longitudeDelta / 2) ** 2;
          const metres = 12_742_000 * Math.asin(Math.min(1, Math.sqrt(arc)));
          if (metres / ((position.timestamp - previous.timestamp) / 1000) > 45) {
            setMessage('Ignoring an implausible GPS jump. Waiting for the next position.');
            return;
          }
        }
        updating.current = true;
        void client.update(orderId, kind, { latitude, longitude, accuracyM: accuracy }).then(() => {
          lastSent.current = { latitude, longitude, timestamp: position.timestamp };
          if (generation.current === current) setMessage(backgroundUnavailable
            ? 'Location updates are active only while this screen is open. Background access is off.'
            : 'Sharing your current location while this screen is open.');
        }).catch(() => {
          if (generation.current === current) setMessage('Location update failed. Sharing will retry with the next GPS reading; check your connection.');
        }).finally(() => { updating.current = false; });
      });
      if (generation.current !== current) { watcher.remove(); return; }
      subscription.current = watcher;
      setRunning(true);
      setMessage(canShareDuringNavigation && !backgroundPermission
        ? 'Location sharing works while Desi Bites stays open. Allow background location to keep sharing while Mappls is open.'
        : 'Waiting for a usable GPS reading.');
    } catch (error) {
      if (generation.current !== current) return;
      await stop();
      throw error;
    }
  }, [backgroundUnavailable, canShareDuringNavigation, estimatedPickupAt?.nanoseconds, estimatedPickupAt?.seconds, kind, orderId, requestBackgroundAccess, stop, uid]);

  useEffect(() => {
    let alive = true;
    api.current = null;
    const current = ++generation.current;
    void (async () => {
      try {
        const module = Platform.OS === 'web' ? await import('./locationApi.web') : await import('./locationApi.native');
        if (!alive) return;
        api.current = module.createLocationApi(uid);
        const session = await api.current.mine(orderId, kind);
        if (!alive || generation.current !== current) return;
        active.current = session.active; setShared(session.active);
        if (session.active) setMessage('An active session exists. Resume location updates or stop sharing.');
      } catch { if (alive) setMessage('Location sharing is unavailable for this order.'); }
    })();
    const appState = AppState.addEventListener('change', state => {
      if (state === 'background' && !background.current && (active.current || generation.current !== current)) void stop();
      if (state === 'active' && background.current && api.current) {
        void api.current.mine(orderId, kind).then(session => {
          if (alive && background.current && !session.active) void stop();
        }).catch(() => {});
      }
    });
    return () => {
      alive = false; generation.current++; appState.remove();
      subscription.current?.remove(); subscription.current = null;
      if (background.current) void stopDeliveryLocationService(uid, orderId).catch(() => {});
      else if (active.current && api.current) void api.current.stop(orderId, kind).catch(() => {});
      background.current = false;
      active.current = false;
    };
  }, [kind, orderId, stop, uid]);

  async function begin() {
    if (!enabled || working || running) return;
    setWorking(true); setMessage('');
    try { await watch(); }
    catch { setMessage('Location could not be read. Check permission and GPS, then retry.'); }
    finally { setWorking(false); }
  }
  return <View style={styles.card}>
    <Text style={styles.title}>{kind === 'pickup' ? 'Optional pickup location sharing' : 'Delivery location sharing'}</Text>
    <Text style={styles.body}>{kind === 'pickup'
      ? 'If you choose to share, the shop owner can see your current location while this pickup order is active. Sharing ends when you stop it, the pickup is collected or cancelled, or the 90-second session expires.'
      : `Your current location is shared with the customer who owns this delivery and the shop owner while this assigned delivery is active.${canShareDuringNavigation ? ' Sharing can continue while navigation is open.' : ''} Sharing starts only after pickup and ends when stopped, delivered, reassigned, revoked, or expired.`}</Text>
    <Text style={styles.body}>{LOCATION_MAP_PROVIDER_NOTICE}</Text>
    {estimatedPickupAt ? <Text style={styles.body}>Expected collection: {new Date(estimatedPickupAt.seconds * 1000).toLocaleString()}</Text> : null}
    {message ? <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text> : null}
    <View style={styles.actions}>
      {!running ? <Pressable accessibilityRole="button" disabled={!enabled || working} onPress={() => void begin()} style={styles.button}><Text style={styles.buttonText}>{working ? 'Requesting permission…' : shared ? 'Resume location sharing' : kind === 'pickup' ? 'I agree — share my location' : 'Share live location'}</Text></Pressable> : null}
      {shared || running ? <Pressable accessibilityRole="button" disabled={working} onPress={() => { setWorking(true); void stop().finally(() => setWorking(false)); }} style={styles.stop}><Text style={styles.stopText}>Stop sharing</Text></Pressable> : null}
    </View>
  </View>;
}
const styles = StyleSheet.create({ card: { padding: 14, borderRadius: 14, borderWidth: 1, borderColor: '#E6D5BB', backgroundColor: '#FFFAF1', gap: 9 }, title: { color: '#4B241E', fontSize: 16, fontWeight: '800' }, body: { color: '#5C433B', fontSize: 13, lineHeight: 18 }, message: { color: '#76513F', fontSize: 12 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, button: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: '#7A2029', alignItems: 'center', justifyContent: 'center' }, buttonText: { color: '#FFF5E7', fontWeight: '700' }, stop: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: '#7A2029', alignItems: 'center', justifyContent: 'center' }, stopText: { color: '#7A2029', fontWeight: '700' } });

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth } from '@react-native-firebase/auth';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState, NativeModules } from 'react-native';
import { isSupabasePreviewEnabled } from '../../backend/supabase/client';
import { id, record } from '../../backend/validation';
import { validCoordinates } from '../maps/coordinates';
import { createLocationApi } from './locationApi.native';

const taskName = 'desii.android.delivery-location';
const storageKey = '@desi_delivery_location_session';
const leaseMs = 90_000;
type Session = { uid: string; orderId: string; lastConfirmedAt: number };

export const canUseDeliveryLocationService = process.env.EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED === '1'
  && isSupabasePreviewEnabled() && NativeModules.DesiiStage1Runtime == null;

let lifecycle: Promise<unknown> = Promise.resolve();
function serialize<T>(action: () => Promise<T>): Promise<T> {
  const result = lifecycle.then(action, action);
  lifecycle = result;
  return result;
}

async function readSession(): Promise<Session | null> {
  const raw = await AsyncStorage.getItem(storageKey);
  if (!raw) return null;
  const value = record(JSON.parse(raw));
  if (typeof value.lastConfirmedAt !== 'number' || !Number.isFinite(value.lastConfirmedAt)) throw new Error('Invalid tracking session.');
  return { uid: id(value.uid), orderId: id(value.orderId), lastConfirmedAt: value.lastConfirmedAt };
}

async function clearSession() {
  await AsyncStorage.removeItem(storageKey);
  if (await Location.hasStartedLocationUpdatesAsync(taskName)) await Location.stopLocationUpdatesAsync(taskName);
}

export async function startDeliveryLocationService(uid: string, orderId: string) {
  if (!canUseDeliveryLocationService || AppState.currentState !== 'active' || getAuth().currentUser?.uid !== uid) {
    throw new Error('Return to the delivery screen and sign in before starting location sharing.');
  }
  await serialize(async () => {
    const existing = await readSession().catch(() => null);
    if (existing && (existing.uid !== uid || existing.orderId !== orderId) && Date.now() - existing.lastConfirmedAt < leaseMs) {
      throw new Error('Stop the other active delivery share first.');
    }
    await AsyncStorage.setItem(storageKey, JSON.stringify({ uid, orderId, lastConfirmedAt: Date.now() }));
    try {
      await Location.startLocationUpdatesAsync(taskName, {
        accuracy: Location.Accuracy.High,
        timeInterval: 8000,
        distanceInterval: 10,
        foregroundService: {
          notificationTitle: 'Desi Bites delivery location',
          notificationBody: 'Your location is shared during this active delivery.',
          killServiceOnDestroy: true,
        },
      });
    } catch (cause) {
      await clearSession().catch(() => {});
      throw cause;
    }
  });
}

export async function stopDeliveryLocationService(uid: string, orderId?: string) {
  if (!canUseDeliveryLocationService) return false;
  return serialize(async () => {
    const existing = await readSession().catch(() => null);
    if (!existing || existing.uid !== uid || (orderId && orderId !== existing.orderId)) return false;
    await clearSession();
    if (getAuth().currentUser?.uid === uid) await createLocationApi(uid).stop(existing.orderId, 'delivery').catch(() => {});
    return true;
  });
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(taskName, async ({ data, error }) => {
  await serialize(async () => {
    const session = await readSession().catch(() => null);
    if (!canUseDeliveryLocationService || error || !session || getAuth().currentUser?.uid !== session.uid
      || Date.now() - session.lastConfirmedAt >= leaseMs) {
      await clearSession();
      if (error && session && getAuth().currentUser?.uid === session.uid) {
        await createLocationApi(session.uid).stop(session.orderId, 'delivery').catch(() => {});
      }
      return;
    }
    const latest = data?.locations?.at(-1);
    if (!latest || Date.now() - latest.timestamp > 30_000) return;
    const { latitude, longitude, accuracy } = latest.coords;
    if (!validCoordinates({ latitude, longitude }) || accuracy == null || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100) return;
    try {
      await createLocationApi(session.uid).update(session.orderId, 'delivery', { latitude, longitude, accuracyM: accuracy });
    } catch (cause) {
      const code = (cause as { code?: string }).code;
      if (code === '42501' || code === '23514' || getAuth().currentUser?.uid !== session.uid) await clearSession();
      return;
    }
    await AsyncStorage.setItem(storageKey, JSON.stringify({ ...session, lastConfirmedAt: Date.now() }));
  }).catch(() => {});
});

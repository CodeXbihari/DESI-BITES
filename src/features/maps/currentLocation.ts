import { validCoordinates, type Coordinates } from './coordinates';

export async function readDeliveryLocation(): Promise<Coordinates> {
  const location = await import('expo-location');
  const permission = await location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new Error('Allow location access or continue with the saved address.');
  if (!await location.hasServicesEnabledAsync()) throw new Error('Turn on location services or continue with the saved address.');
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const { coords, timestamp } = await Promise.race([
      location.getCurrentPositionAsync({ accuracy: location.Accuracy.High }),
      new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('Location timed out. Try again or use the saved address.')), 15_000); }),
    ]);
    if (!validCoordinates(coords) || coords.accuracy == null || !Number.isFinite(coords.accuracy) || coords.accuracy < 0 || coords.accuracy > 100
      || !Number.isFinite(timestamp) || Date.now() - timestamp > 30_000) {
      throw new Error('A precise location is unavailable. Try again outdoors or use the saved address.');
    }
    return { latitude: coords.latitude, longitude: coords.longitude };
  } finally { clearTimeout(timeout); }
}

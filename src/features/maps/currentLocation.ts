import { validCoordinates, type Coordinates } from './coordinates';

export async function readDeliveryLocation(): Promise<Coordinates> {
  const location = await import('expo-location');
  const permission = await location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Allow location in your device or browser settings, or continue with your typed address.');
  }
  const { coords, timestamp } = await location.getCurrentPositionAsync({ accuracy: location.Accuracy.High });
  if (!validCoordinates(coords) || coords.accuracy == null || !Number.isFinite(coords.accuracy)
    || coords.accuracy < 0 || coords.accuracy > 100
    || !Number.isFinite(timestamp) || Date.now() - timestamp > 30_000) {
    throw new Error('Your location is unclear. Try again outdoors or continue with your typed address.');
  }
  return { latitude: coords.latitude, longitude: coords.longitude };
}

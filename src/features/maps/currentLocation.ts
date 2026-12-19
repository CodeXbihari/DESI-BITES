import { Platform } from 'react-native';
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

export async function geocodeDeliveryAddress(address: {
  addressLine: string; area: string; city: string; pincode: string;
}): Promise<Coordinates> {
  const location = await import('expo-location');
  if (Platform.OS === 'android') {
    const permission = await location.requestForegroundPermissionsAsync();
    if (!permission.granted) throw new Error('Allow location access to calculate delivery for this address.');
  }
  const query = [address.addressLine, address.area, address.city, address.pincode, 'India']
    .map(part => part.trim()).filter(Boolean).join(', ');
  let results: Awaited<ReturnType<typeof location.geocodeAsync>>;
  try {
    results = await location.geocodeAsync(query);
  } catch {
    throw new Error('This address could not be located. Check the street, area, city and PIN code.');
  }
  const match = results.find(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    && point.latitude >= -90 && point.latitude <= 90 && point.longitude >= -180 && point.longitude <= 180);
  if (!match) throw new Error('This address could not be located. Check the street, area, city and PIN code.');
  return { latitude: match.latitude, longitude: match.longitude };
}

export async function readCurrentAddressFields() {
  const point = await readDeliveryLocation();
  const location = await import('expo-location');
  let results: Awaited<ReturnType<typeof location.reverseGeocodeAsync>>;
  try {
    results = await location.reverseGeocodeAsync(point);
  } catch {
    throw new Error('Your location was found, but its address could not be looked up. Enter the address manually.');
  }
  const result = results[0];
  if (!result) throw new Error('Your location was found, but its address could not be looked up. Enter the address manually.');
  const street = [result.streetNumber, result.street].filter((part): part is string => !!part?.trim()).join(' ');
  const area = result.subregion?.trim() || result.district?.trim() || result.city?.trim() || '';
  const city = result.city?.trim() || result.district?.trim() || result.region?.trim() || '';
  const addressLine = street || result.name?.trim() || '';
  const pincode = result.postalCode?.replace(/\D/g, '').slice(0, 6) || '';
  return { addressLine, area, city, pincode };
}

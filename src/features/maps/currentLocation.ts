import { Platform } from 'react-native';
import { validCoordinates, type Coordinates } from './coordinates';

export async function readDeliveryLocation(): Promise<Coordinates & { accuracyM: number }> {
  const location = await import('expo-location');
  const permission = await location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new Error('Allow location access or continue with the saved address.');
  if (!await location.hasServicesEnabledAsync()) throw new Error('Turn on location services or continue with the saved address.');
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let firstFix: Awaited<ReturnType<typeof location.getCurrentPositionAsync>>;
  try {
    firstFix = await Promise.race([
      location.getCurrentPositionAsync({ accuracy: location.Accuracy.BestForNavigation }),
      new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('Location timed out. Try again or use the saved address.')), 15_000); }),
    ]);
    if (!isFreshFix(firstFix)) throw new Error('A precise location is unavailable. Try again outdoors or use the saved address.');
    if (firstFix.coords.accuracy! <= 10) return { latitude: firstFix.coords.latitude, longitude: firstFix.coords.longitude, accuracyM: firstFix.coords.accuracy! };
  } finally { clearTimeout(timeout); }

  let best = firstFix;
  let subscription: Awaited<ReturnType<typeof location.watchPositionAsync>> | undefined;
  return new Promise<Coordinates & { accuracyM: number }>((resolve, reject) => {
    let settled = false;
    const finish = (point?: Coordinates & { accuracyM: number }, error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(refineTimeout);
      subscription?.remove();
      if (point) resolve(point);
      else reject(error ?? new Error('A precise location is unavailable. Try again outdoors or use the saved address.'));
    };
    const refineTimeout = setTimeout(() => {
      finish(isFreshFix(best) && best.coords.accuracy! <= 50 ? { latitude: best.coords.latitude, longitude: best.coords.longitude, accuracyM: best.coords.accuracy! } : undefined);
    }, 15_000);
    void location.watchPositionAsync({ accuracy: location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 }, fix => {
      if (!isFreshFix(fix)) return;
      if (!isFreshFix(best) || fix.coords.accuracy! < best.coords.accuracy!) best = fix;
      if (fix.coords.accuracy! <= 10) finish({ latitude: fix.coords.latitude, longitude: fix.coords.longitude, accuracyM: fix.coords.accuracy! });
    }, error => finish(undefined, new Error(error || 'Precise GPS could not be read.')))
      .then(value => { subscription = value; if (settled) value.remove(); })
      .catch(reason => finish(undefined, reason instanceof Error ? reason : new Error('Precise GPS could not be read.')));
  });
}

function isFreshFix(fix: { coords: { latitude: number; longitude: number; accuracy: number | null }; timestamp: number }): boolean {
  return validCoordinates(fix.coords) && fix.coords.accuracy != null && Number.isFinite(fix.coords.accuracy)
    && fix.coords.accuracy >= 0 && fix.coords.accuracy <= 1000
    && Number.isFinite(fix.timestamp) && Date.now() - fix.timestamp >= -5_000 && Date.now() - fix.timestamp <= 15_000;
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
    throw new Error('This address could not be located. Check the street, area and PIN code.');
  }
  const match = results.find(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    && point.latitude >= -90 && point.latitude <= 90 && point.longitude >= -180 && point.longitude <= 180);
  if (!match) throw new Error('This address could not be located. Check the street, area and PIN code.');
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
  return { addressLine, area, city, pincode, latitude: point.latitude, longitude: point.longitude, accuracyM: point.accuracyM };
}

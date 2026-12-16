export interface Coordinates {
  latitude: number;
  longitude: number;
}

export function validCoordinates(point: Coordinates): boolean {
  return Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
    && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;
}

export function configuredCafeCoordinates(): Coordinates | undefined {
  const latitude = process.env.EXPO_PUBLIC_CAFE_LATITUDE?.trim();
  const longitude = process.env.EXPO_PUBLIC_CAFE_LONGITUDE?.trim();
  if (!latitude || !longitude) return undefined;
  const point = { latitude: Number(latitude), longitude: Number(longitude) };
  return validCoordinates(point) ? point : undefined;
}

export function mapplsBikingUrl(point: Coordinates, native = false): string {
  const origin = native ? 'mappls://' : 'https://mappls.com/';
  return `${origin}navigation?places=${point.latitude},${point.longitude}&isNav=true&mode=biking`;
}

export function googleMapsDirectionsUrl(point?: Coordinates, address?: string): string | undefined {
  const destination = point && validCoordinates(point)
    ? `${point.latitude},${point.longitude}`
    : address?.trim();
  if (!destination) return undefined;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

export type DirectionsPlatform = 'android' | 'ios' | 'web';

export function directionsUrlCandidates(platform: DirectionsPlatform, point?: Coordinates, address?: string): string[] {
  const validPoint = point && validCoordinates(point) ? point : undefined;
  const destination = validPoint ? `${validPoint.latitude},${validPoint.longitude}` : address?.trim();
  if (!destination) return [];
  const google = googleMapsDirectionsUrl(validPoint, destination);
  if (platform === 'android') return [
    ...(validPoint ? [mapplsBikingUrl(validPoint, true), mapplsBikingUrl(validPoint)] : []),
    ...(google ? [google] : []),
  ];
  if (platform === 'ios') {
    const apple = `https://maps.apple.com/?daddr=${encodeURIComponent(destination)}&dirflg=d`;
    return [apple, ...(google ? [google] : [])];
  }
  return google ? [google] : [];
}

export async function openDirectionsInMaps(
  platform: DirectionsPlatform, point: Coordinates | undefined, address: string | undefined,
  openUrl: (url: string) => Promise<void>,
): Promise<boolean> {
  for (const url of directionsUrlCandidates(platform, point, address)) {
    try { await openUrl(url); return true; } catch { /* Try the next installed-map/web fallback. */ }
  }
  return false;
}

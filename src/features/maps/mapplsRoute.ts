import { validCoordinates, type Coordinates } from './coordinates';

export interface RoadRoute {
  distanceM: number;
  durationSeconds: number;
  path: Coordinates[];
  updatedAt: number;
}

export async function readMapplsBikeRoute(origin: Coordinates, destination: Coordinates, signal?: AbortSignal): Promise<RoadRoute> {
  const key = process.env.EXPO_PUBLIC_MAPPLS_WEB_STATIC_KEY;
  if (!key || !validCoordinates(origin) || !validCoordinates(destination)) throw new Error('A Mappls route is unavailable.');
  const positions = `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`;
  const params = new URLSearchParams({ geometries: 'geojson', steps: 'true', access_token: key });
  const response = await fetch(`https://route.mappls.com/route/direction/route_adv/biking/${positions}?${params}`, { signal });
  if (!response.ok) throw new Error('Mappls could not calculate a road route.');
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || !('routes' in data) || !Array.isArray(data.routes)) throw new Error('Mappls returned an invalid route.');
  const route = data.routes[0] as { distance?: unknown; duration?: unknown; geometry?: { coordinates?: unknown } } | undefined;
  if (!route || typeof route.distance !== 'number' || !Number.isFinite(route.distance) || route.distance < 0
    || typeof route.duration !== 'number' || !Number.isFinite(route.duration) || route.duration < 0) throw new Error('Mappls returned no usable route.');
  const raw = route.geometry?.coordinates;
  const path = Array.isArray(raw) ? raw.filter((point): point is [number, number] => Array.isArray(point) && point.length >= 2
    && typeof point[0] === 'number' && typeof point[1] === 'number')
    .map(([longitude, latitude]) => ({ longitude, latitude })).filter(validCoordinates) : [];
  return { distanceM: route.distance, durationSeconds: route.duration, path, updatedAt: Date.now() };
}

import { geocodeDeliveryAddress } from './currentLocation';
import { validCoordinates, type Coordinates } from './coordinates';

export interface MapplsSuggestion { eLoc: string; name: string; address: string }
const key = process.env.EXPO_PUBLIC_MAPPLS_WEB_STATIC_KEY;

export async function searchMapplsPlaces(query: string, signal?: AbortSignal): Promise<MapplsSuggestion[]> {
  if (!key || query.trim().length < 3) return [];
  const params = new URLSearchParams({ query: query.trim().slice(0, 45), access_token: key });
  const response = await fetch(`https://search.mappls.com/search/places/autosuggest/json?${params}`, { signal });
  if (!response.ok) throw new Error('Mappls place search is unavailable.');
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || !('suggestedLocations' in data) || !Array.isArray(data.suggestedLocations)) return [];
  return data.suggestedLocations.filter((value): value is { eLoc: string; placeName: string; placeAddress: string } =>
    value && typeof value.eLoc === 'string' && typeof value.placeName === 'string' && typeof value.placeAddress === 'string')
    .slice(0, 6).map(value => ({ eLoc: value.eLoc, name: value.placeName, address: value.placeAddress }));
}

export async function locateMapplsSuggestion(suggestion: MapplsSuggestion): Promise<Coordinates> {
  if (!key) throw new Error('Mappls search is not configured.');
  const params = new URLSearchParams({ address: `${suggestion.name}, ${suggestion.address}`, access_token: key });
  const response = await fetch(`https://search.mappls.com/search/address/geocode?${params}`);
  if (response.ok) {
    const data: unknown = await response.json();
    const results = data && typeof data === 'object' && 'copResults' in data ? data.copResults : null;
    const first = Array.isArray(results) ? results[0] : results;
    if (first && typeof first === 'object' && 'latitude' in first && 'longitude' in first) {
      const point = { latitude: Number(first.latitude), longitude: Number(first.longitude) };
      if (validCoordinates(point)) return point;
    }
  }
  return geocodeDeliveryAddress({ addressLine: suggestion.name, area: suggestion.address, city: '', pincode: '' });
}

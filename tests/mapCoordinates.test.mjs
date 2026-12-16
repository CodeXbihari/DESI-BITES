import assert from 'node:assert/strict';
import { test } from 'node:test';
import { directionsUrlCandidates, googleMapsDirectionsUrl, mapplsBikingUrl, openDirectionsInMaps, validCoordinates } from '../src/features/maps/coordinates.ts';

test('rejects nonfinite and out-of-range delivery coordinates', () => {
  assert.equal(validCoordinates({ latitude: -90, longitude: 180 }), true);
  assert.equal(validCoordinates({ latitude: 90.1, longitude: 0 }), false);
  assert.equal(validCoordinates({ latitude: 0, longitude: -180.1 }), false);
  assert.equal(validCoordinates({ latitude: 0, longitude: NaN }), false);
});

test('Mappls navigation preserves coordinate order and requests biking', () => {
  const url = new URL(mapplsBikingUrl({ latitude: 12.345, longitude: 76.543 }));
  assert.equal(url.origin, 'https://mappls.com');
  assert.equal(url.pathname, '/navigation');
  assert.equal(url.searchParams.get('places'), '12.345,76.543');
  assert.equal(url.searchParams.get('mode'), 'biking');
  assert.equal(url.searchParams.get('isNav'), 'true');
});

test('Google Maps directions uses a valid pin or falls back to the typed address', () => {
  assert.equal(
    googleMapsDirectionsUrl({ latitude: 12.345, longitude: 76.543 }, 'ignored address'),
    'https://www.google.com/maps/dir/?api=1&destination=12.345%2C76.543',
  );
  assert.equal(
    googleMapsDirectionsUrl(undefined, '22 Main Street, Mysuru'),
    'https://www.google.com/maps/dir/?api=1&destination=22%20Main%20Street%2C%20Mysuru',
  );
  assert.equal(googleMapsDirectionsUrl(undefined, '   '), undefined);
  assert.equal(googleMapsDirectionsUrl({ latitude: 94, longitude: 76 }, 'Mysuru'),
    'https://www.google.com/maps/dir/?api=1&destination=Mysuru');
});

test('delivery directions select platform maps and keep destination fallbacks', () => {
  const point = { latitude: 12.9, longitude: 77.5 };
  assert.deepEqual(directionsUrlCandidates('android', point), [
    'mappls://navigation?places=12.9,77.5&isNav=true&mode=biking',
    'https://mappls.com/navigation?places=12.9,77.5&isNav=true&mode=biking',
    'https://www.google.com/maps/dir/?api=1&destination=12.9%2C77.5',
  ]);
  assert.deepEqual(directionsUrlCandidates('ios', point), [
    'https://maps.apple.com/?daddr=12.9%2C77.5&dirflg=d',
    'https://www.google.com/maps/dir/?api=1&destination=12.9%2C77.5',
  ]);
  assert.deepEqual(directionsUrlCandidates('web', undefined, '1 Main St'), [
    'https://www.google.com/maps/dir/?api=1&destination=1%20Main%20St',
  ]);
});

test('delivery navigation falls back when the preferred map app cannot open', async () => {
  const calls = [];
  const opened = await openDirectionsInMaps('android', { latitude: 12.9, longitude: 77.5 }, undefined, async url => {
    calls.push(url);
    if (calls.length < 3) throw new Error('map app unavailable');
  });
  assert.equal(opened, true);
  assert.equal(calls.length, 3);
  assert.equal(await openDirectionsInMaps('ios', undefined, undefined, async () => {}), false);
});

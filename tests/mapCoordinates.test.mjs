import assert from 'node:assert/strict';
import { test } from 'node:test';
import { googleMapsDirectionsUrl, mapplsBikingUrl, validCoordinates } from '../src/features/maps/coordinates.ts';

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

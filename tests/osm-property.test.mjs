import { register } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
register('./source-loader.mjs', import.meta.url);
const { nearestSide, readProperty, unitAt, lookupProperty } = await import(
  '../src/composables/osmProperty.ts'
);
const ring = [
  [23, 42],
  [23.001, 42],
  [23.001, 42.001],
  [23, 42.001],
  [23, 42],
];
const shape = { type: 'Polygon', coordinates: [ring] };
const pin = { lng: 23.0005, lat: 42.0005 };
const building = {
  type: 'way',
  id: 10,
  tags: {
    building: 'apartments',
    'building:levels': '6',
    'addr:street': 'Черни връх',
    'addr:housenumber': '17',
  },
  geometry: ring.map(([lon, lat]) => ({ lon, lat })),
};
test('side identifies outward compass direction independent of ring winding', () => {
  for (const coords of [ring, [...ring].reverse()]) {
    const polygon = { ...shape, coordinates: [coords] };
    assert.equal(nearestSide(polygon, { ...pin, lat: 42.001 }).direction, 'North');
    assert.equal(nearestSide(polygon, { ...pin, lat: 42 }).direction, 'South');
    assert.equal(nearestSide(polygon, { ...pin, lng: 23 }).direction, 'West');
    assert.equal(nearestSide(polygon, { ...pin, lng: 23.001 }).direction, 'East');
  }
});
test('OSM address and entries belong to selected building, excluding neighbouring shops', () => {
  const data = readProperty(
    [
      building,
      {
        type: 'node',
        id: 2,
        lon: 23.001,
        lat: pin.lat,
        tags: { entrance: 'yes', ref: 'А', 'addr:flats': '1-10' },
      },
      { type: 'node', id: 3, lon: 23.002, lat: pin.lat, tags: { shop: 'yes', name: 'Other' } },
      { type: 'node', id: 4, lon: pin.lng, lat: pin.lat, tags: { 'addr:unit': '12', level: '3' } },
    ],
    shape,
    pin,
  );
  assert.equal(data.address, 'Черни връх 17');
  assert.equal(data.levels, '6');
  assert.equal(data.units.length, 2);
  assert.ok(data.units.some((u) => u.label === 'Entrance А · Flats 1-10'));
  const match = unitAt(data.units, pin);
  assert.equal(data.units[match].level, '3');
  assert.equal(data.units[match].label, 'Unit 12');
});
test('indoor footprints highlight only an unambiguous unit', () => {
  const room = {
    type: 'way',
    id: 11,
    tags: { indoor: 'room', 'addr:unit': '3' },
    geometry: building.geometry,
  };
  const data = readProperty([building, room], shape, pin);
  assert.equal(unitAt(data.units, pin), 0);
  assert.deepEqual(data.units[0].shape, shape);
  assert.equal(unitAt([...data.units, { ...data.units[0], level: '2' }], pin), -1);
});
test('reverse geocoding is a nearby hint only, and service failure is explicit', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.includes('photon')
      ? Response.json({
          features: [
            {
              geometry: { coordinates: [pin.lng, pin.lat] },
              properties: { street: 'Central', housenumber: 7 },
            },
          ],
        })
      : new Response(null, { status: 503 }),
  );
  const property = await lookupProperty(shape, pin, new AbortController().signal);
  assert.equal(property.address, '');
  assert.equal(property.nearbyAddress, 'Central 7');
  assert.equal(property.incomplete, true);
});

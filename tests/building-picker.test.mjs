import { register } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';

register('./source-loader.mjs', import.meta.url);
const { pickingBuilding, createPicker, distance } = await import('../src/composables/buildingPicker.ts');
const pin = { lat: 42.7, lng: 23.3 };
const geometry = {
  type: 'Polygon',
  coordinates: [
    [
      [23, 42],
      [24, 42],
      [24, 43],
      [23, 43],
      [23, 42],
    ],
  ],
};
function setup() {
  const sources = { base: { type: 'vector', url: 'https://example.com/tiles.json' } };
  const layers = [{ id: 'basemap-building', type: 'fill', source: 'base', 'source-layer': 'building' }];
  const values = {};
  const map = {
    zoom: 17,
    hits: [],
    getZoom() {
      return this.zoom;
    },
    getStyle: () => ({ version: 8, layers, sources }),
    getLayer: (id) => layers.find((l) => l.id === id),
    addLayer: (l) => layers.push(l),
    removeLayer: (id) =>
      layers.splice(
        layers.findIndex((l) => l.id === id),
        1,
      ),
    addSource: (id, s) => {
      sources[id] = s;
    },
    getSource: (id) =>
      sources[id] && {
        setData: (d) => {
          values[id] = d;
        },
      },
    removeSource: (id) => delete sources[id],
    setLayoutProperty(id, key, v) {
      values[id + '-' + key] = v;
    },
    queryRenderedFeatures(_point, options) {
      assert.deepEqual(options.layers, ['picker-osm']);
      return this.hits;
    },
  };
  return { map, values, picker: createPicker(map) };
}
test('valid MapLibre style, zoom gate, OSM only, clear and disposal', () => {
  const { map, values, picker } = setup();
  assert.deepEqual(
    validateStyleMin(map.getStyle()).map((e) => e.message),
    [],
  );
  assert.ok(pickingBuilding(map));
  assert.deepEqual(Object.keys(map.getStyle().sources), [
    'base',
    'picker-osm',
    'picker-focus',
    'picker-hover',
    'picker-area',
    'picker-unit',
  ]);
  map.hits = [{ layer: { id: 'picker-osm' }, id: 123, geometry }];
  map.zoom = 15;
  assert.equal(picker.hit({}), undefined);
  map.zoom = 16;
  assert.deepEqual(picker.select({}, pin), pin);
  assert.deepEqual(values['picker-focus'].features[1].geometry.coordinates, [23.3, 42.7]);
  picker.area(pin);
  for (const [lng, lat] of values['picker-area'].coordinates)
    assert.ok(Math.abs(distance(pin, { lng, lat }) - 1000) < 1);
  assert.deepEqual(
    validateStyleMin(map.getStyle()).map((e) => e.message),
    [],
  );
  picker.clear();
  assert.equal(values['picker-focus'].features.length, 0);
  assert.equal(values['picker-area'].features.length, 0);
  picker.destroy();
  assert.equal(pickingBuilding(map), false);
  assert.equal(map.getStyle().layers.length, 1);
  assert.deepEqual(Object.keys(map.getStyle().sources), ['base']);
});
test('OSM outline never implies a cadastral match and clicking empty space clears it', () => {
  const { map, values, picker } = setup();
  map.hits = [{ layer: { id: 'picker-osm' }, geometry, id: 123 }];
  assert.deepEqual(picker.select({}, pin), pin);
  assert.deepEqual(values['picker-focus'].features[0].geometry, geometry);
  assert.equal(map.getLayer('picker-osm-selected'), undefined);
  map.hits = [];
  assert.equal(picker.select({}, pin), undefined);
  assert.equal(values['picker-focus'].features.length, 0);
});
test('hover and selection isolate one polygon even when tile features share an ID', () => {
  const { map, values, picker } = setup();
  const hole = [
    [23.2, 42.6],
    [23.4, 42.6],
    [23.4, 42.8],
    [23.2, 42.8],
    [23.2, 42.6],
  ];
  const court = [...geometry.coordinates, hole];
  const inner = [
    [
      [23.25, 42.65],
      [23.35, 42.65],
      [23.35, 42.75],
      [23.25, 42.75],
      [23.25, 42.65],
    ],
  ];
  map.hits = [
    { layer: { id: 'picker-osm' }, id: 0, geometry: { type: 'Polygon', coordinates: court } },
    { layer: { id: 'picker-osm' }, id: 0, geometry: { type: 'MultiPolygon', coordinates: [court, inner] } },
  ];
  picker.outline(picker.hit({}, pin));
  assert.deepEqual(values['picker-hover'], { type: 'Polygon', coordinates: inner });
  picker.select({}, pin);
  assert.equal(values['picker-hover'].features.length, 0);
  assert.deepEqual(values['picker-focus'].features[0].geometry, { type: 'Polygon', coordinates: inner });
  picker.select({}, { lat: 42.5, lng: 23.1 });
  assert.deepEqual(values['picker-focus'].features[0].geometry.coordinates, court);
  assert.equal(picker.select({}, { lat: 42.62, lng: 23.22 }), undefined);
});
test('changing buildings clears the unit pin and highlighted side', () => {
  const { map, values, picker } = setup();
  map.hits = [{ geometry }];
  picker.select({}, pin);
  const edge = { type: 'LineString', coordinates: geometry.coordinates[0].slice(0, 2) };
  picker.showUnit(pin, edge);
  assert.deepEqual(values['picker-unit'].features[0].geometry, edge);
  assert.equal(values['picker-dot-visibility'], 'none');
  picker.select({}, pin);
  assert.equal(values['picker-unit'].features.length, 0);
  assert.equal(values['picker-dot-visibility'], 'visible');
});

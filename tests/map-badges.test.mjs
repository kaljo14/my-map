import { register } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createExpression } from '@maplibre/maplibre-gl-style-spec';

register('./source-loader.mjs', import.meta.url);
const { categories, places, poiBadge, poiKey } = await import('../src/composables/poiBadges.ts');
const expression = createExpression(['concat', 'poi-', poiKey], 'layers[0].layout.icon-image');

test('MapLibre and the popup choose the same badge across OSM tags and fallbacks', () => {
  assert.equal(expression.result, 'success');
  for (const [properties, key] of [
    [{ amenity: 'cafe', category: 'food' }, 'cafe'],
    [{ amenity: '', shop: 'bakery', category: 'retail' }, 'bakery'],
    [{ amenity: 'unknown', tourism: 'hotel' }, 'hotel'],
    [{ leisure: 'playground' }, 'playground'],
    [{ shop: 'unknown', category: 'retail' }, 'retail'],
    [{ category: 'unknown' }, 'other'],
    [{}, 'other'],
  ]) {
    assert.equal(expression.value.evaluate({}, { properties }), 'poi-' + key);
    assert.equal(poiBadge(properties), places[key] ?? categories[key]);
  }
});

test('each mapped type has a vector glyph and an unambiguous sprite name', () => {
  for (const [name, badge] of Object.entries(places)) {
    assert.ok(!Object.hasOwn(categories, name));
    assert.match(badge.path, /^M/);
    assert.match(badge.color, /^#[0-9a-f]{6}$/i);
  }
  assert.notEqual(places.cafe.path, places.restaurant.path);
  assert.notEqual(places.school.path, places.kindergarten.path);
});

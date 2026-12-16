import { register } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
register('./source-loader.mjs', import.meta.url);

const { rentChange, possibleMatch, rentLabel, areaLabel, addressLink } = await import('../src/api/adresLocations.ts');

test('distinguish ranges, unknown prices and incompatible price bases', () => {
  assert.equal(areaLabel({ area_sqm: 100, area_max_sqm: 200 }), '100–200 m²');
  assert.equal(rentLabel({ price_from: true, price_eur: 600 }), 'From €600/mo');
  assert.equal(rentLabel({ price_eur: null, baseline: true }), 'Price unknown');
  const current = { price_eur: 900, vat: 'included', price_from: false };
  const old = { ...current, price_eur: 1000 };
  assert.equal(rentChange({ history: [current, old] }).delta, -100);
  for (const change of [{ price_from: true }, { vat: 'excluded' }, { price_eur: null }]) {
    assert.equal(rentChange({ history: [current, { ...old, ...change }] }), null);
  }
});

test('match across portals only with similar size, type and position', () => {
  const a = { source: 'address', property_type: 'Магазин', area_sqm: 100, lat: 42.7, lng: 23.3, floor: 0 };
  const b = { ...a, source: 'bgproperties', property_type: 'Shop', area_sqm: 102, lat: 42.7003 };
  assert(possibleMatch(a, b));
  for (const change of [{ source: 'address' }, { lat: null }, { lng: 23.5 }, { floor: 1 },
    { area_sqm: 120 }, { area_max_sqm: 150 }, { property_type: 'Office' }]) {
    assert(!possibleMatch(a, { ...b, ...change }));
  }
});

test('only allow portal listing links', () => {
  const url = 'https://www.bulgarianproperties.com/Shops_in_Bulgaria/AD101BG_Shop_for_rent_in_Sofia.html';
  assert.equal(addressLink(url), url);
  assert.equal(addressLink(url.replace('.com/', '.com.invalid/')), undefined);
  assert.equal(addressLink('javascript:alert(1)'), undefined);
});

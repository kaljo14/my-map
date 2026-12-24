import { register } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
register('./source-loader.mjs', import.meta.url);
const { lang } = await import('../src/language.ts');
lang.value = 'en';

const { rentChange, matchListings, possibleMatch, rentLabel, areaLabel, addressLink } = await import('../src/api/adresLocations.ts');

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

test('only confirmed links move a marker and preserve the original pin', async () => {
  const { mapOffer } = await import('../src/api/adresLocations.ts');
  const offer = { source: 'address', offer_id: 1, lat: null, lng: null };
  assert.equal(mapOffer(offer), undefined);
  const resolution = { status: 'building_confirmed', building_id: '1.2.3.4', lat: 42, lng: 23 };
  assert.equal(mapOffer({ ...offer, resolution }).originalPin, null);
  const original = { ...offer, lat: 42.1, lng: 23.1, resolution };
  const marker = mapOffer(original);
  assert.deepEqual(marker.originalPin, { lat: 42.1, lng: 23.1 });
  assert.equal(marker.lat, 42);
  assert.equal(original.lat, 42.1);
});

test('reverse lookup excludes stale and confirmed offers and keeps separate portals', async () => {
  const { nearbyOffers } = await import('../src/api/adresLocations.ts');
  const key = { version: 'v1', building_id: '1.2.3.4' };
  const resolution = { version: 'v1', status: 'needs_review', candidates: [{ ...key, distance: 12, covers: false }] };
  const row = { offer_id: 2, source: 'address', resolution };
  const other = { ...row, source: 'bgproperties', resolution: { ...resolution, candidates: [{ ...key, distance: 0, covers: true }] } };
  const rows = [row, other, { ...row, resolution: { ...resolution, version: 'v2' } },
    { ...row, resolution: { ...resolution, status: 'unit_confirmed' } }];
  assert.deepEqual(nearbyOffers(rows, key).map(x => x.offer.source), ['bgproperties','address']);
  assert.deepEqual(nearbyOffers(rows, { ...key, building_id: '1.2.3.5' }), []);
});

test('sale prices show full totals and allow Sofia apartment links', () => {
  assert.equal(rentLabel({ price_eur: 750 }, true), '€750');
  assert.equal(rentLabel({ price_eur: 800, price_from: true }, true), 'From €800');
  for (const url of [
    'https://www.bulgarianproperties.com/Apartments_(various_types)_in_Bulgaria/AD123BG_Apartments_(various_types)_for_sale_in_Sofia.html',
    'https://home2u.bg/en/property/%e2%9c%a8flat-2/',
  ]) assert.equal(addressLink(url), url);
  assert.equal(addressLink('https://home2u.bg/en/property/%2f..%2f/'), undefined);
});

test('match Sofia apartments across adjacent cells without merging portal IDs', () => {
  const a = { offer_id: 1, source: 'address', property_type: 'Двустаен апартамент', area_sqm: 80, lat: 42.7, lng: 23.3 };
  const b = { ...a, source: 'bgproperties', property_type: '1-bedroom apartment', lat: 42.6998 };
  const links = matchListings([a, b, { ...b, offer_id: 2, lat: 42.69 }]);
  assert.deepEqual(links.get('address:1'), [b]);
  assert.deepEqual(links.get('bgproperties:1'), [a]);
});

test('cover photos only load from the corresponding property media host', async () => {
  const { offerImage } = await import('../src/api/adresLocations.ts');
  for (const [source, image_url] of [
    ['address', 'https://address.bg/storage/uploads/offers/101/101/370x200/1.jpg'],
    ['bgproperties', 'https://static.bulgarianproperties.com/property-images/medium1/101.jpg'],
    ['home2u', 'https://home2u.skyholding.media/2026/08/flat.webp'],
  ]) {
    assert.equal(offerImage({ source, image_url }), image_url);
    for (const bad of [null, 'javascript:alert(1)', image_url + '/../a.jpg', image_url.replace('https:', 'http:'), 'https://example.org/a.jpg']) {
      assert.equal(offerImage({ source, image_url: bad }), '');
    }
  }
  assert.equal(offerImage({ source: 'address', image_url: 'https://home2u.skyholding.media/2026/08/flat.jpg' }), '');
});

test('Imoti links and unpinned cross-portal review hints', () => {
  const url = 'https://imoti.bg/наеми/офис/софия/лозенец-123.htm';
  assert.equal(addressLink(url), url);
  assert.equal(addressLink(url.replace('.bg/', '.bg.invalid/')), undefined);
  const a = { source: 'imoti', offer_id: 1, property_type: 'Офис', area_sqm: 50, price_eur: 600, neighborhood: 'Лозенец', floor: 3, lat: null, lng: null };
  const b = { ...a, source: 'home2u', neighborhood: 'Lozenets', property_type: 'Office' };
  assert.deepEqual(matchListings([a, b]).get('imoti:1'), [b]);
  for (const change of [{ floor: 2 }, { neighborhood: 'Редута' }, { price_eur: 610 }, { price_from: true }]) {
    assert.equal(matchListings([a, { ...b, ...change }]).size, 0);
  }
});

test('Imot.bg is distinct from Imoti.bg and supports Sofia land and rental links', async () => {
  const { offerImage, portalName } = await import('../src/api/adresLocations.ts');
  const url = 'https://www.imot.bg/obiava-1r179743250986764-prodava-partsel-grad-sofiya-moderno-predgradie';
  const rental = 'https://www.imot.bg/obiava-2d178956994631221-dava-pod-naem-tristaen-apartament-grad-sofiya-zona-b-18';
  assert.equal(addressLink(url), url);
  assert.equal(addressLink(rental), rental);
  assert.equal(addressLink(url.replace('grad-sofiya', 'oblast-sofiya')), undefined);
  assert.equal(addressLink(url.replace('imot.bg', 'imoti.bg')), undefined);
  assert.equal(portalName('imot'), 'Imot.bg');
  assert.equal(rentLabel({ price_usd: 140000, price_eur: null }, true), '$' + (140000).toLocaleString());
  const image_url = 'https://imotstatic1.focus.bg/imot/photosimotbg/1/764/1r179743250986764_a.jpg';
  assert.equal(offerImage({ source: 'imot', image_url }), image_url);
  assert.equal(offerImage({ source: 'imoti', image_url }), '');
  const a = { source: 'imot', offer_id: 1, property_type: 'Парцел/Терен', area_sqm: 286, price_eur: 49990, neighborhood: 'Модерно предградие', lat: null, lng: null };
  const b = { ...a, offer_id: 2 };
  assert.deepEqual(matchListings([a, b]).get('imot:1'), [b]);
});

test('gallery preserves photo order, validates each URL and supports older covers', async () => {
  const { offerImages } = await import('../src/api/adresLocations.ts');
  const cover = 'https://imoti.bg/assets/offers/small/flat.jpg';
  const second = 'https://imoti.bg/assets/offers/large/room.jpg';
  assert.deepEqual(offerImages({ source: 'imoti', image_url: cover }), [cover]);
  assert.deepEqual(offerImages({ source: 'imoti', image_url: cover,
    image_urls: [cover, null, 'https://imoti.bg/assets/offers/agents/avatar.jpg', second, second] }), [cover, second]);
  const full = 'https://imotstatic3.focus.bg/imot/photosimotbg/1/993//big1/1c179691299246993_v4.jpg';
  assert.deepEqual(offerImages({ source: 'imot', image_urls: [full] }), [full]);
});

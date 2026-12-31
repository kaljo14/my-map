import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { checkPortalPin, checkPortalListings } = await import('../src/api/portalPins.ts')
const { default: api, mapOffer, matchListings } = await import('../src/api/adresLocations.ts')
const { marketAreas } = await import('../src/api/marketAreas.ts')
const { defaults, matches, fetchMarket } = await import('../src/api/monitor.ts')
const wrong = {
  source: 'address',
  offer_id: 1,
  neighborhood: 'Люлин 9',
  lng: 23.302,
  lat: 42.789,
  area_sqm: 70,
  property_type: 'Office',
}

test('a remote portal pin becomes neighborhood-only for filters, mapping and matches', () => {
  const offer = checkPortalPin(wrong)
  assert.equal(offer.lat, null)
  assert.equal(offer.lng, null)
  assert.equal(mapOffer(offer), undefined)
  assert.match(offer.hiddenPin, /advertised neighborhood/)
  assert.equal(marketAreas([offer], ['ЖК. ЛЮЛИН 9']).get('ЖК. ЛЮЛИН 9')[0], offer)
  assert(!matches(offer, { ...defaults(), location: 'mapped' }))
  assert(
    !matches(offer, {
      ...defaults(),
      polygon: [
        [23, 42],
        [24, 42],
        [24, 43],
        [23, 43],
      ],
    }),
  )
  assert.equal(matchListings([offer, { ...wrong, source: 'bgproperties' }]).size, 0)
  assert.equal(wrong.lat, 42.789)
})

test('district validation preserves subdivisions, nearby pins, parent areas and explicitly named villages', () => {
  for (const [neighborhood, lng, lat] of [
    ['Lyulin 9', 23.275, 42.718],
    ['Izgrev', 23.3481, 42.6696],
    ['ж.к. Люлин 9', 23.267, 42.719],
    ['Ovcha Kupel', 23.266, 42.676],
    ['Павлово', 23.266, 42.66],
    ['Лозенец', 23.316, 42.664],
    ['Бистрица', 23.36, 42.589],
    ['Бояна', 23.288, 42.643],
    ['Хладилника', 23.336, 42.657],
    ['Камбаните', 23.36, 42.61],
    ['Манастирски ливади - изток', 23.295, 42.66],
    [null, 23.322, 42.69],
  ]) {
    const row = { neighborhood, lng, lat }
    assert.equal(checkPortalPin(row), row, neighborhood)
  }
  for (const [neighborhood, lng, lat] of [
    ['Lyulin 9', 23.228, 42.717],
    ['Изгрев', 23.3747, 42.8201],
    ['Izgrev', 23.178, 42.7146],
    ['Павлово', 23.353, 42.822],
    ['Ovcha Kupel', 23.474, 42.599],
    ['Манастирски ливади - запад', 23.275, 42.718],
    [null, 23.302, 42.789],
    ['Sofia', 25, 43],
    ['Center', null, 42.69],
    ['Center', NaN, 42.69],
  ])
    assert(checkPortalPin({ neighborhood, lng, lat }).hiddenPin, neighborhood)
  assert.equal(checkPortalPin({ lat: null, lng: null }).hiddenPin, undefined)
})

test('discard pin-derived candidates and preserve confirmed building and unit positions', () => {
  const resolution = {
    status: 'needs_review',
    candidates: [{ building_id: 'a' }],
    shared: true,
    lat: 42.719,
    lng: 23.267,
  }
  const reviewed = checkPortalPin({ ...wrong, resolution })
  assert.equal(reviewed.resolution.status, 'unlocated')
  assert.deepEqual(reviewed.resolution.candidates, [])
  assert.equal(reviewed.resolution.shared, false)
  for (const status of ['unit_confirmed', 'building_confirmed']) {
    const confirmed = checkPortalPin({ ...wrong, resolution: { ...resolution, status, building_id: 'a' } })
    assert.equal(mapOffer(confirmed).lat, resolution.lat)
    assert.equal(mapOffer(confirmed).originalPin, null)
  }
  const clean = checkPortalListings({ offers: [wrong], archive: [wrong], events: [1] })
  assert.equal(clean.archive[0].lat, null)
  assert.deepEqual(clean.events, [1])
})

test('a commercial veto from the API survives missing coordinates and clears provisional buildings', () => {
  const hiddenPin = 'Outside the advertised neighborhood'
  const candidate = {
    ...wrong, lat: null, lng: null, hiddenPin,
    resolution: { status: 'needs_review', building_id: 'p', lat: 42.71, lng: 23.3,
      candidates: [{ building_id: 'p' }], shared: true },
  }
  const clean = checkPortalPin(candidate)
  assert.equal(clean.hiddenPin, hiddenPin)
  assert.deepEqual(clean.resolution.candidates, [])
  assert.equal(mapOffer(clean), undefined)
  assert(!matches(clean, { ...defaults(), location: 'mapped' }))
  assert(matches(clean, { ...defaults(), location: 'unplaced' }))
  assert.deepEqual(checkPortalPin(clean), clean)
  const confirmed = checkPortalPin({ ...candidate, resolution: {
    ...candidate.resolution, status: 'building_confirmed',
  } })
  assert.equal(mapOffer(confirmed).lng, 23.3)
  assert(matches(confirmed, { ...defaults(), location: 'unplaced' }))
  assert(!matches(confirmed, { ...defaults(), location: 'mapped' }))
  assert(!matches(confirmed, { ...defaults(), polygon: [[22,42],[25,42],[25,44],[22,44]] }))
})

test('monitor, companion map and legacy fallback sanitize both markets before display', async (t) => {
  const { default: http } = await import('../src/api/httpClient.ts')
  t.mock.method(http, 'get', async (url) => ({
    ok: true,
    headers: new Headers(),
    json: async () =>
      url.endsWith('adres-locations') ? [wrong] : { offers: [wrong], archive: [wrong], events: [] },
  }))
  for (const sale of [true, false]) {
    for (const data of [await api.current(sale), await fetchMarket(sale, new AbortController().signal)]) {
      assert.equal(data.offers[0].lat, null)
      assert.equal(data.archive[0].lng, null)
    }
  }
  assert.equal((await api.getListings())[0].lat, null)
})

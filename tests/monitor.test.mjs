import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { eventType, changes, matches, defaults, inPeriod, key, priceMovement } = await import('../src/api/monitor.ts')

test('compare like-for-like prices and separate multiple transitions', () => {
  const before = { price_eur: '1000', vat: 'included', floor: 0, area_sqm: '40.00' }
  const after = { ...before, price_eur: '900' }
  const e = { kind: 'price_changed', before, after }
  assert.equal(eventType(e), 'cut')
  assert.equal(eventType({ ...e, before: after, after: before }), 'increase')
  for (const field of [
    { vat: 'excluded' }, { price_from: true }, { price_eur: null }, { price_eur: -1 },
    { price_eur: 'Infinity' }, { currency: 'BGN' }, { area_sqm: '50' }, { area_max_sqm: '60' }, { floor: 1 },
  ])
    assert.equal(eventType({ ...e, after: { ...after, ...field } }), 'price_changed')
  assert.deepEqual(changes({ ...e, kind: 'terms_changed', after: { ...after, floor: 1 } }), ['floor · 0 → 1'])
  assert.equal(eventType({ ...e, kind: 'relisted' }), 'relisted')
  assert.equal(eventType({ ...e, kind: 'withdrawn', after: null }), 'withdrawn')
  const usd = { ...before, currency: 'USD', price_eur: null, price_usd: 1000 }
  assert.deepEqual(priceMovement({ ...e, before: usd, after: { ...usd, price_usd: 900 } }), {
    currency: 'USD', amount: -100, percent: -10,
  })
})
test('Sofia date boundaries and rolling periods', () => {
  const now = Date.parse('2026-07-02T02:00:00Z')
  const at = '2026-07-01T21:00:00Z'
  assert(inPeriod(at, 'today', now))
  assert(!inPeriod('2026-07-01T20:59:59Z', 'today', now))
  assert(inPeriod(at, 'custom', now, '2026-07-02', '2026-07-02'))
  assert(inPeriod(at, '1', now))
  assert(!inPeriod(at, '1', now + 86400000))
})
test('inventory includes unplaced and missing listings and respects portal identity', () => {
  const o = { source: 'address', offer_id: 34, area_sqm: 20, area_max_sqm: 55, missing_count: 1 }
  assert.notEqual(key(o), key({ ...o, source: 'home2u' }))
  assert(matches(o, defaults()))
  assert(matches(o, { ...defaults(), location: 'none', min: 50 }))
  assert(!matches(o, { ...defaults(), location: 'mapped' }))
  assert(!matches(o, { ...defaults(), max: 1000 }))
})
test('sloping saved area edges match ST_Covers without rounding an outside point onto the edge', () => {
  const triangle = [[23.2, 42.6], [23.36, 42.76], [23.56, 42.5]]
  for (const polygon of [triangle, [...triangle].reverse(), [...triangle, triangle[0]]]) {
    const f = { ...defaults(), polygon }
    for (const [lng, lat, keep] of [[23.24, 42.64, false], [23.28, 42.68, true],
      [23.24, 42.63, true], [23.24, 42.65, false], [23.2, 42.6, true]]) {
      assert.equal(matches({lng, lat}, f), keep)
    }
  }
})

test('saved areas only match coordinates inside the polygon', () => {
  const f = {
    ...defaults(),
    polygon: [
      [23, 42],
      [24, 42],
      [24, 43],
      [23, 43],
    ],
  }
  assert(matches({ lat: 42.7, lng: 23.32 }, f))
  for (const [lng, lat] of [...f.polygon, [24, 42.5], [23.5, 43]]) {
    assert(matches({ lat, lng }, f))
  }
  assert(!matches({ lat: 43.000001, lng: 23.5 }, f))
  assert(!matches({ lat: 42.5, lng: 23 }, { ...f, polygon: [[23, 42], [23, 43]] }))
  assert(!matches({ lat: 43.1, lng: 23.32 }, f))
  assert(!matches({ lat: null, lng: null }, f))
})

const { marketAreas, isMarketTile } = await import('../src/api/marketAreas.ts')

test('unpinned offers share named SofiaPlan areas across portal spellings, without creating pins', () => {
  const names = [
    'КВ. МАЛИНОВА ДОЛИНА',
    'В.З. МАЛИНОВА ДОЛИНА',
    'КВ. КРЪСТОВА ВАДА',
    'ЦЕНТЪР',
    'ЖК. СТУДЕНТСКИ ГРАД',
    'ЖК. ХАДЖИ ДИМИТЪР',
    'ЖК. ЗОНА Б-5-3',
    'ЖК. МЛАДОСТ 1А',
  ]
  const rows = [
    'Malinova dolina',
    'Кръстова вада',
    'Krustova Vada',
    'Krastova Vada',
    'Tsentar',
    'Center',
    'Studentski city',
    'Hadji Dimitar',
    'Zone B-5-3',
    'Mladost 1A',
  ].map((neighborhood, offer_id) => ({ neighborhood, offer_id, lat: null, lng: null }))
  const groups = marketAreas(rows, names)
  assert.deepEqual(
    [...groups.values()].map((group) => group.length),
    [1, 3, 2, 1, 1, 1, 1],
  )
  assert.equal(groups.get(names[0])[0], rows[0])
  assert(!groups.has(names[1]))
  assert(!matches(rows[0], { ...defaults(), location: 'mapped' }))
  assert(
    !matches(rows[0], {
      ...defaults(),
      polygon: [
        [23, 42],
        [24, 42],
        [24, 43],
      ],
    }),
  )
})

test('district matching rejects ambiguous, city-only, partial and already located offers', () => {
  const names = [
    'ЖК. ОВЧА КУПЕЛ 1',
    'ЖК. ОВЧА КУПЕЛ 2',
    'СОФИЯ',
    'КВ. ИЗГРЕВ',
    'ЖК. МЛАДОСТ 1',
    'КВ. ТЕСТ',
    'ЖК. ТЕСТ',
    'ЖК. ЗОНА Б-5-3',
    'ЦЕНТЪР',
    'КВ. МАНАСТИРСКИ ЛИВАДИ',
  ]
  const rows = [
    'Ovcha Kupel',
    'Sofia',
    'София',
    'Izgrev',
    'Mladost',
    'test',
    'Zona B53',
    null,
    'Манастирски ливади - изток',
  ].map((neighborhood) => ({ neighborhood }))
  rows.push(
    { neighborhood: 'Center', lat: 42.6, lng: 23.3 },
    { neighborhood: 'Center', resolution: { building_id: 'a', lat: 42.6, lng: 23.3 } },
  )
  assert.equal(marketAreas(rows, names).size, 0)
  assert.equal(marketAreas([{ neighborhood: 'Center' }], []).size, 0)
})

test('only same-origin SofiaPlan neighborhood tiles can receive credentials', () => {
  const origin = 'https://example.test'
  const path = '/api/martin/sofiaplan_neighborhoods_tiles/10/1/1'
  assert(isMarketTile(origin + path, origin))
  assert(!isMarketTile('https://tiles.openfreemap.org' + path, origin))
  assert(!isMarketTile('https://example.test.evil.test' + path, origin))
  assert(!isMarketTile(origin + '/api/martin/other/10/1/1', origin))
  assert(!isMarketTile(origin + '/style.json?url=' + path, origin))
})

test('one neighborhood per bilingual name, with distinct subdivisions and villa zones', async () => {
  const { districtOptions, districtMatches } = await import('../src/api/districts.ts')
  const rows = districtOptions(['Lozenets','Лозенец','Младост 1','Mladost 1A','Младост 1А',
    'Малинова долина','в.з. Малинова долина','Center','Център'])
  assert.equal(rows.length, 6)
  assert.deepEqual(rows.filter(n => districtMatches(n, 'Lozen')), ['Лозенец'])
  assert.deepEqual(rows.filter(n => districtMatches(n, 'ж.к. Младост')), ['Младост 1','Младост 1А'])
  assert.deepEqual(rows.filter(n => districtMatches(n, 'Cent')), ['Център'])
  assert.equal(matches({property_type:'House'}, {...defaults(), query:'къща'}), true)
  const saved = {...defaults(), district:'Lozenets', type:'къща'}
  assert.equal(matches({neighborhood:'Лозенец',property_type:'House'}, saved), true)
  assert.equal(matches({neighborhood:'Лозенец',property_type:'Office'}, saved), false)
  assert.equal(matches({neighborhood:'Младост 1А'}, {...defaults(),district:'Mladost 1'}),false)
})

test('city and village names remain searchable after the Bulgarian label is selected', async () => {
  const { districtMatches } = await import('../src/api/districts.ts')
  for (const [label, alias] of [['с. Казичене','village Kazichene'], ['гр. Нови Искър','city Novi Iskar'],
    ['СПЗ Слатина','Industrial Zone Slatina'], ['Връбница','Vrubnitsa'], ['Белите брези','Бели брези']])
    assert.equal(districtMatches(label, alias), true)
})

import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

register('./source-loader.mjs', import.meta.url)
const { directions, modeName, nameOf, network, sofiaDate, TRANSIT_TYPES, validDay } =
  await import('../src/composables/surfaceService.ts')

const platform = (mode, code) => ({ mode, code, name: 'ПЛОЩАД', en: 'Square', point: [23.31, 42.68] })
const service = {
  sha256: 'a'.repeat(64),
  service_date: '2026-12-24',
  retrieved_at: '2026-12-24T05:30:00Z',
  stops: {
    B: platform('bus', '07'),
    C: platform('bus', '08'),
    D: platform('bus', '09'),
    T: platform('tram', '07'),
    U: platform('tram', '08'),
  },
  shapes: {
    S: [
      [23.31, 42.68],
      [23.32, 42.68],
    ],
    S2: [
      [23.32, 42.68],
      [23.31, 42.68],
    ],
    X: [
      [23.31, 42.68],
      [23.31, 42.69],
    ],
  },
  patterns: [
    { mode: 'bus', number: '3', route: 'A3', shape: 'S', stops: ['B', 'C', 'D'], trips: 14 },
    { mode: 'bus', number: '3', route: 'A3', shape: 'S2', stops: ['D', 'C', 'B'], trips: 15 },
    { mode: 'bus', number: '3', route: 'A3', shape: 'S', stops: ['B', 'C'], trips: 1 },
    { mode: 'bus', number: '83', route: 'A83', shape: 'S', stops: ['B', 'C', 'D'], trips: 9 },
    { mode: 'tram', number: '3', route: 'TM3', shape: 'X', stops: ['T', 'U', 'T'], trips: 7 },
  ],
}

test('Sofia service date follows local midnight and daylight saving time', () => {
  assert.equal(sofiaDate(new Date('2026-12-23T21:59:59Z')), '2026-12-23')
  assert.equal(sofiaDate(new Date('2026-12-23T22:00:00Z')), '2026-12-24')
  assert.equal(sofiaDate(new Date('2026-07-14T21:00:00Z')), '2026-07-15')
})
test('stops, shared shapes, individual lines and overlapping public route numbers stay aligned', () => {
  const all = network(service, TRANSIT_TYPES, '')
  assert.equal(validDay(service), true)
  assert.equal(all.platforms.size, 5)
  assert.deepEqual(
    all.routes.map((p) => p.route),
    ['A3', 'A83', 'TM3'],
  )
  assert.deepEqual(
    all.shapes.get('S').map((p) => p.route),
    ['A3', 'A3', 'A83'],
  )
  assert.deepEqual(
    directions(all.platforms.get('C'), 'C').map((p) => p.stops.at(-1)),
    ['B', 'D', 'D', 'C'],
  )
  assert.equal(all.platforms.get('T').length, 1)
  const one = network(service, TRANSIT_TYPES, 'A3')
  assert.deepEqual([...one.platforms.keys()], ['B', 'C', 'D'])
  assert.equal(one.visible.length, 3)
  assert.equal(network(service, ['tram'], 'A3').visible.length, 0)
  assert.equal(network(service, [], '').platforms.size, 0)
  assert.equal(network(service, TRANSIT_TYPES, 'unknown').shapes.size, 0)
})
test('stop language follows the feed and partial data cannot replace a valid day', () => {
  assert.equal(nameOf(service.stops.B, 'en'), 'Square')
  assert.equal(nameOf(service.stops.B, 'bg'), 'ПЛОЩАД')
  assert.equal(nameOf({ ...service.stops.B, en: undefined }, 'en'), 'ПЛОЩАД')
  assert.equal(modeName('trolleybus', 'bg'), 'Тролейбус')
  assert.equal(validDay({ ...service, shapes: {} }), false)
  assert.equal(validDay({ ...service, stops: {} }), false)
  assert.equal(validDay({ ...service, patterns: [] }), false)
  assert.equal(validDay({ ...service, sha256: '' }), false)
  assert.equal(validDay({ ...service, service_date: '2026-02-31' }), false)
  assert.equal(validDay({ ...service, retrieved_at: 'unknown' }), false)
})
test('full scheduled holiday replay', { skip: !process.env.SOFIA_SURFACE_JSON }, () => {
  const day = JSON.parse(readFileSync(process.env.SOFIA_SURFACE_JSON))
  assert.ok(validDay(day))
  const full = network(day, TRANSIT_TYPES, '')
  assert.equal(full.routes.length, 121)
  assert.equal(full.platforms.size, 3148)
  assert.equal(full.shapes.size, 421)
  assert.equal(full.visible.length, 426)
  assert.equal(full.platforms.has('A1074'), false)
  assert.equal(full.platforms.has('TM6181'), false)
  assert.equal(day.stops.TM1074.name, 'МЛАДЕЖКИ ТЕАТЪР')
  for (const p of full.routes) {
    const route = network(day, TRANSIT_TYPES, p.route)
    assert.ok(route.platforms.size > 1)
    assert.ok(route.shapes.size > 0)
    assert.ok(route.visible.every((pattern) => pattern.route === p.route))
  }
})

test('failed or partial refresh preserves the last valid revision and retry recovers', async (t) => {
  const { default: http } = await import('../src/api/httpClient.ts')
  const { useTransitStops } = await import('../src/composables/useTransitStops.ts')
  const transit = useTransitStops()
  const failed = t.mock.method(http, 'get', async () => ({ ok: false, status: 503 }))
  const pending = transit.load()
  assert.equal(transit.loading.value, true)
  await Promise.all([pending, transit.load()])
  assert.equal(failed.mock.callCount(), 1)
  assert.equal(transit.loading.value, false)
  assert.equal(transit.failed.value, true)
  assert.equal(transit.day.value, undefined)
  failed.mock.mockImplementation(async () => ({ ok: true, json: async () => service }))
  await transit.load()
  assert.equal(transit.failed.value, false)
  assert.equal(transit.day.value, service)
  failed.mock.mockImplementation(async () => ({ ok: true, json: async () => ({ ...service, patterns: [] }) }))
  await transit.load()
  assert.equal(transit.failed.value, true)
  assert.equal(transit.day.value, service)
  const next = { ...service, service_date: '2026-12-25' }
  failed.mock.mockImplementation(async () => ({ ok: true, json: async () => next }))
  await transit.load()
  assert.equal(transit.failed.value, false)
  assert.equal(transit.day.value, next)
})

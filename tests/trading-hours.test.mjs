import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { register } from 'node:module'
import { test } from 'node:test'
register('./source-loader.mjs', import.meta.url)
const {
  tradingDate,
  tradingUrl,
  tradingDefaults,
  tradingRole,
  tradingCoverage,
  tradingProximity,
  tradingReport,
  tradingCategories,
  decodeTradingPlaces,
  loadTradingPlaces,
  evaluateHours,
  validTradingTime,
} = await import('../src/components/sites/tradingHours.ts')

const raw = JSON.parse(readFileSync(new URL('../public' + tradingUrl, import.meta.url)))
const places = decodeTradingPlaces(raw)
const serdika = { lng: 23.32135772705078, lat: 42.69779586791992 }
const lyulin = { lng: 23.25678253173828, lat: 42.718605041503906 }
const date = '2027-01-13'
const coffee = { ...tradingDefaults('coffee'), date }

test('dated OSM extract has unique IDs and an explicit unknown for absent schedules', () => {
  assert.equal(raw.date, tradingDate)
  assert.match(raw.source, /OpenStreetMap.*ODbL/)
  assert.equal(places.length, 8141)
  assert.equal(new Set(places.map((p) => p.id)).size, places.length)
  assert.equal(places.filter((p) => p.hours).length, 5377)
  assert.deepEqual(new Set(places.map((p) => p.category)), new Set(tradingCategories))
  for (const invalid of [
    { date: '2020-01-01' },
    { bounds: [] },
    { rows: raw.rows.slice(1) },
    { rows: [raw.rows[1], ...raw.rows.slice(1)] },
  ]) {
    assert.throws(() => decodeTradingPlaces({ ...raw, ...invalid }))
  }
})

test('failed fetch is retryable, successful snapshot shared without private query parameters', async (t) => {
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, tradingUrl)
    return ++requests === 1 ? new Response('', { status: 503 }) : Response.json(raw)
  })
  await assert.rejects(loadTradingPlaces())
  const [a, b] = await Promise.all([loadTradingPlaces(), loadTradingPlaces()])
  assert.equal(requests, 2)
  assert.equal(a, b)
  assert.equal(a.length, places.length)
})

test('Sofia civil dates, holiday exceptions, overnight rollover and ambiguous strings', () => {
  const at = (hours, day = date, time = '07:45') => evaluateHours({ hours }, day, time)
  assert.equal(at('Mo-Fr 07:45-09:00'), 'open')
  assert.equal(at('Mo-Fr 07:45-09:00', date, '09:00'), 'closed')
  assert.equal(at('Mo-Fr 07:45-09:00', '2027-01-16'), 'closed')
  assert.equal(at('Tu 22:00-03:00', date, '00:15'), 'open')
  assert.equal(at('Mo-Su 06:00-21:00; PH off', '2027-01-01'), 'closed')
  assert.equal(at('24/7'), 'open')
  for (const hours of ['', 'not a schedule', 'sunrise-sunset', '07:00+', 'unknown'])
    assert.equal(at(hours), 'unknown')
  for (const [d, time] of [
    ['2027-02-29', '07:45'],
    ['2027-03-28', '03:15'],
    ['2027-03-28', '24:00'],
    ['', '09:00'],
    [date, ''],
  ]) {
    assert.equal(validTradingTime(d, time), false)
    assert.equal(at('24/7', d, time), 'unknown')
  }
  assert.equal(validTradingTime('2027-03-28', '04:00'), true)
  assert.equal(validTradingTime('2027-10-31', '03:15'), true)
})

test('replays the Serdika morning and lunch checks, preserves unpinned and partial columns', () => {
  const edge = { lat: 42.69, lng: 23.522 }
  assert.equal(tradingCoverage(edge, 150), 'complete')
  const near = tradingProximity([undefined, serdika, edge, lyulin, serdika], places, 500)
  assert.deepEqual(near.coverage, ['unplaced', 'complete', 'partial', 'complete', 'complete'])
  const morning = tradingReport(near, coffee).totals
  assert.equal(morning[0], null)
  assert.equal(morning[2], null)
  assert.deepEqual(morning[1], morning[4])
  assert.equal(morning[1].shared, morning[1].all.total)
  assert.deepEqual(morning[1].direct, {
    open: 7,
    closed: 23,
    unknown: 6,
    total: 36,
  })
  assert.deepEqual(morning[1].substitute, {
    open: 43,
    closed: 26,
    unknown: 14,
    total: 83,
  })
  assert.deepEqual(tradingReport(near, { ...coffee, time: '13:00' }).totals[1].direct, {
    open: 29,
    closed: 1,
    unknown: 6,
    total: 36,
  })
  const salons = tradingReport(near, { ...tradingDefaults('salon'), date }).totals[3]
  assert.deepEqual(salons.direct, { open: 0, closed: 0, unknown: 4, total: 4 })
  const empty = tradingReport(tradingProximity([serdika], [], 500), coffee)
  assert.deepEqual(empty.totals[0].all, {
    open: 0,
    closed: 0,
    unknown: 0,
    total: 0,
  })
})

test('closer radius, shared IDs and per-place roles remain consistent across sites', () => {
  const a = { lng: 23.32, lat: 42.69 },
    b = { lng: 23.322, lat: 42.69 }
  const fixture = [
    { id: 1, name: 'Same name', category: 'cafe', hours: '24/7', ...a },
    { id: 2, name: 'Same name', category: 'cafe', hours: '', ...b },
    {
      id: 3,
      name: 'Bakery',
      category: 'bakery',
      hours: '08:00-19:00',
      lng: 23.321,
      lat: 42.69,
    },
  ]
  const near = tradingProximity([a, b], fixture, 150)
  assert.deepEqual(
    near.hits.map((h) => h.count),
    [1, 1, 2],
  )
  assert.equal(near.hits[0].distances[0], 0)
  assert.equal(near.hits[0].distances[1], null)
  assert.deepEqual(
    tradingProximity([a, b], fixture, 500).hits.map((h) => h.count),
    [2, 2, 2],
  )
  const s = { ...coffee, overrides: { 1: 'ignore', 3: 'both' } }
  assert.equal(tradingRole(fixture[2], coffee), 'substitute')
  assert.equal(tradingRole(fixture[2], s), 'both')
  const [left, right] = tradingReport(near, s).totals
  assert.equal(left.shared, 1)
  assert.equal(left.direct.closed, 1)
  assert.equal(left.anchor.closed, 1)
  assert.equal(left.all.total, 1)
  assert.equal(right.all.total, 2)
  assert.equal(right.all.unknown, 1)
  assert.equal(tradingDefaults('coffee', '20:30').time, '20:30')
  assert.equal(tradingDefaults('office').roles.cafe, 'anchor')
})

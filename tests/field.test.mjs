import assert from 'node:assert/strict'
import { test } from 'node:test'
import { register } from 'node:module'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
register('./source-loader.mjs', import.meta.url)

const { freshSite, validRow } = await import('../src/components/sites/site.ts')
const {
  currentCounts,
  currentApproaches,
  emptyField,
  validField,
  matchedWindows,
  conflicts,
  comparable,
  fieldAlertCount,
  observationDays,
} = await import('../src/components/sites/field.ts')
const { decodeGraph, previewRoute, alongRoute, diagram, loadGraph, loadExits, routeUrl, exitsUrl } =
  await import('../src/components/sites/fieldRoutes.ts')
const pin = { lat: 42.697796, lng: 23.321358 }
const b = { lat: 42.6980936, lng: 23.3214994 }
const date = '2025-11-07'
const count = {
  ...pin,
  date,
  time: '07:45',
  minutes: 15,
  passers: 35,
  direction: 'both',
  weather: 'dry',
  visibility: 'limited',
  queue: 'no',
  event: '',
  note: '',
}
const approach = { ...pin, name: 'Exit 10', fromLat: b.lat, fromLng: b.lng, walked: '', note: 'Check steps' }
const notice = {
  name: 'Car park',
  mode: 'road',
  from: '2025-10-31',
  to: '2025-11-06',
  source: 'Checked on site',
  checked: '2025-10-27',
}
const fixture = (point = pin) => {
  const row = freshSite({ name: 'Test', point })
  Object.assign(row.data.location, { evidence: 'contact', source: 'Call', reviewer: 'AB', date })
  row.data.field = {
    fitout: '2025-10-30',
    opening: '2025-11-03',
    counts: [{ ...count, ...point }],
    approaches: [{ ...approach, ...point }],
    notices: [{ ...notice }],
  }
  return row
}
test('saved evidence stays bound to its confirmed door, and district-only leads do not need field records', () => {
  const row = fixture()
  assert.ok(validRow(row))
  assert.ok(validRow(freshSite({ name: 'District only' })))
  assert.equal(currentCounts(row.data).length, 1)
  assert.equal(currentApproaches(row.data).length, 1)
  row.data.location.point = b
  assert.deepEqual(currentCounts(row.data), [])
  assert.deepEqual(currentApproaches(row.data), [])
  row.data.location.point = pin
  row.data.location.evidence = 'candidate'
  assert.deepEqual(currentCounts(row.data), [])
  assert.equal(row.data.field.counts.length, 1)
})

test('strict private field limits, date order and required observations preserve measured zero', () => {
  const f = fixture().data.field
  assert.ok(validField(emptyField()))
  assert.ok(validField({ ...f, counts: [{ ...count, passers: 0 }] }))
  for (const field of [
    null,
    {},
    [],
    { ...f, other: 1 },
    { ...f, opening: '2025-10-01' },
    { ...f, fitout: '2025-02-29' },
    { ...f, counts: Array(21).fill(count) },
    { ...f, approaches: Array(6).fill(approach) },
    { ...f, notices: Array(11).fill(notice) },
  ])
    assert.equal(validField(field), false)
  for (const patch of [
    { date: '2222-01-01' },
    { passers: null },
    { passers: 2.5 },
    { passers: -1 },
    { minutes: 0 },
    { minutes: 181 },
    { time: '24:00' },
    { weather: 'mild' },
    { lng: 20 },
    { note: 'X'.repeat(301) },
  ])
    assert.equal(validField({ ...f, counts: [{ ...count, ...patch }] }), false)
  for (const patch of [{ fromLat: 30 }, { name: '  ' }, { walked: '2099-12-31' }])
    assert.equal(validField({ ...f, approaches: [{ ...approach, ...patch }] }), false)
  for (const patch of [{ from: '2025-11-07' }, { checked: '2099-01-01' }, { mode: 'all' }, { name: '' }])
    assert.equal(validField({ ...f, notices: [{ ...notice, ...patch }] }), false)
})

test('same-day duplicates do not create repeat visits, unmatched doors remain explicit', () => {
  const x = fixture().data,
    y = fixture(b).data
  y.field.counts[0].passers = 0
  x.field.counts.push({ ...count }, { ...count, date: '2025-11-14', passers: 20 })
  const matches = matchedWindows([x, freshSite({ name: 'No pin' }).data, y])
  assert.deepEqual(
    matches.map((g) => g.map((xs) => xs.map((c) => c.passers))),
    [[[35, 20], [], [0]]],
  )
  for (const patch of [
    { direction: 'one' },
    { weather: 'unknown' },
    { weather: 'wet' },
    { time: '08:15' },
    { date: '2025-11-08' },
    { minutes: 30 },
    { event: 'Street fair' },
  ]) {
    y.field.counts = [{ ...count, ...b, ...patch }]
    assert.deepEqual(matchedWindows([x, y]), [])
  }
  assert.equal(comparable({ ...count, time: '23:55' }, [{ ...notice, from: '2025-11-08', to: '2025-11-08' }]), false)
})

test('inclusive fit-out, opening week, visits and follow-ups keep modes distinct and count each notice once', () => {
  const d = fixture().data
  const f = d.field
  d.due = '2025-11-06'
  const hit = conflicts(notice, f, observationDays(d))
  assert.deepEqual(hit, { opening: true, fitout: true, visits: ['2025-11-06'], active: true })
  assert.equal(fieldAlertCount(f), 1)
  assert.equal(fieldAlertCount(undefined), 0)
  assert.equal(conflicts({ ...notice, from: '2025-11-09', to: '2025-11-09' }, f).opening, true)
  assert.equal(conflicts({ ...notice, from: '2025-11-10', to: '2025-11-10' }, f).active, false)
  assert.equal(conflicts(notice, emptyField(), ['2025-11-01']).active, true)
  assert.equal(conflicts(notice, emptyField()).active, false)
})

const readAsset = (url) => readFileSync(new URL('../public' + url, import.meta.url))
const graph = decodeGraph(gunzipSync(readAsset(routeUrl)).buffer)
const exits = JSON.parse(readAsset(exitsUrl))
const first = exits.find((e) => e.id === 4914401867),
  last = exits.find((e) => e.id === 3072156536)
test('real Sofia graph finds a longer mapped path and steps between two public metro references', () => {
  assert.equal(graph.nodes.length, 420062)
  assert.equal(graph.edges.length, 887510)
  assert.equal(exits.length, 283)
  const route = previewRoute(graph, first, last)
  assert.ok(route.length > 202 && route.length < 204)
  assert.ok(route.direct > 154 && route.direct < 157)
  assert.ok(route.toGap < 1 && route.fromGap < 1)
  assert.ok(route.path.some((p) => p.steps))
  const other = previewRoute(graph, first, { lat: 42.69505, lng: 23.32454 })
  assert.equal(diagram(other).crossings.length, 1)
  assert.ok(!diagram(other).path.includes('NaN'))
  assert.equal(previewRoute(graph, first, first), 'same')
  assert.equal(previewRoute(graph, first, { lat: 42.56, lng: 23.55 }), 'bounds')
  assert.equal(previewRoute(graph, first, { lat: 42.56, lng: 23.32 }), 'far')
})
test('unmapped links and one-way restrictions do not yield a direct-line route', () => {
  const a = { lng: 23.32, lat: 42.69 },
    end = { lng: 23.321, lat: 42.69 }
  const directed = decodeGraph(
    new Uint32Array([0x3152464c, 2, (19000 << 16) | 32000, (19000 << 16) | 32100, 0, 1, 1, 1]).buffer,
  )
  assert.equal(previewRoute(directed, a, end).path.length, 2)
  assert.equal(previewRoute(directed, end, a), 'disconnected')
  assert.equal(previewRoute(directed, a, { ...end, lng: 23.33 }), 'snap')
  assert.throws(() => decodeGraph(new Uint32Array([0x3152464c, 2, 1, 2, 0, 1, 1, 7]).buffer))
})
test('20 m route corridor respects segment projection and approach order', () => {
  const a = { lat: 42.69, lng: 23.32 },
    end = { ...a, lng: 23.322 }
  const before = { lat: 42.6901, lng: 23.3206 },
    after = { lat: 42.69, lng: 23.3217 }
  assert.deepEqual(
    alongRoute([a, end], [after, { ...before, lat: 42.6903 }, before]).map((h) => h.place),
    [before, after],
  )
})
test('route preview fetches the two static, coordinate-free files once and retries a failed graph', async (t) => {
  let failed = true
  const fetch = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.ok([routeUrl, exitsUrl].includes(url))
    if (url === routeUrl && failed) return new Response('Error', { status: 503 })
    return new Response(readAsset(url))
  })
  await assert.rejects(loadGraph())
  failed = false
  const [g, h, items] = await Promise.all([loadGraph(), loadGraph(), loadExits()])
  assert.equal(g, h)
  assert.equal(g.nodes.length, graph.nodes.length)
  assert.deepEqual(exits, items)
  assert.equal(fetch.mock.callCount(), 3)
})

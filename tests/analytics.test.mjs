import { register } from 'node:module'
import { setImmediate as flush } from 'node:timers/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { analyticsRows, analyticsCsv, observedTotal, previousRange, sofiaMidnight, validRange } =
  await import('../src/api/analytics.ts')

test('calendar separates unobserved, failed and quiet days and counts repeated edits', () => {
  const rows = analyticsRows({
    scan_days: [
      { day: '2026-03-28', completed: 3, portals: 2 },
      { day: '2026-03-29', completed: 0, portals: 0 },
      { day: '2026-03-31', completed: 1, portals: 1 },
    ],
    daily: [
      { day: '2026-03-28', label: 'cut', count: 2 },
      { day: '2026-03-28', label: 'cut', count: 1 },
      { day: '2026-03-28', label: 'terms_changed', count: 16 },
    ],
  }, { start: '2026-03-27', end: '2026-04-01' },
  [{ day: '2026-03-28', active: 12, median: 9.5 }])
  assert.deepEqual(rows.map(d => d.cut), [null, 3, null, null, 0, null])
  assert.equal(observedTotal(rows, 'cut'), 3)
  assert.equal(observedTotal(rows, 'increase'), 0)
  assert.equal(observedTotal(rows.slice(2, 4), 'cut'), null)
  assert.equal(rows[1].active, 12)
  assert.equal(rows[4].active, null)
  assert.match(analyticsCsv(rows, false), /EUR\/m²\/month/)
  assert.doesNotMatch(analyticsCsv(rows, true), /month/)
  assert.match(analyticsCsv(rows, true), /2026-03-30,0,0,,,,,,,/)
})

test('previous calendar period and Sofia midnight honor daylight saving', () => {
  assert.deepEqual(previousRange({ start: '2026-03-30', end: '2026-04-01' }),
    { start: '2026-03-27', end: '2026-03-29' })
  assert.equal(sofiaMidnight('2026-03-30') - sofiaMidnight('2026-03-29'), 23 * 3600000)
  assert.equal(sofiaMidnight('2026-10-26') - sofiaMidnight('2026-10-25'), 25 * 3600000)
})

test('no scans returns no fabricated history', () => {
  assert.deepEqual(analyticsRows({}), [])
  assert.deepEqual(analyticsRows({}, { start: '2026-02-01', end: '2026-01-01' }), [])
})

test('baseline-only collection does not imply zero changes', () => {
  const rows = analyticsRows({ scan_days: [{ day: '2026-03-28', completed: 1, portals: 1, baselines: 1 }] })
  assert.equal(observedTotal(rows, 'new'), null)
  assert.equal(observedTotal(rows, 'cut'), null)
})

test('custom periods require real ordered calendar dates', () => {
  const range = (start, end) => validRange({ start, end })
  assert.equal(range('2026-02-29', '2026-03-01'), false)
  assert.equal(range('2026-02-28', ''), false)
  assert.equal(range('2026-02-28', '2026-02-27'), false)
  assert.equal(range('2024-02-29', '2024-02-29'), true)
})

test('history pools all portals across pages and retains property and neighborhood filters', async t => {
  const { default: http } = await import('../src/api/httpClient.ts')
  const { fetchHistory } = await import('../src/api/monitor.ts')
  const params = new URLSearchParams({ type: 'Office', district: 'Лозенец' })
  const requests = []
  t.mock.method(http, 'get', async path => {
    const query = new URL(path, 'http://localhost').searchParams
    requests.push(query)
    const source = query.get('source') || 'all'
    const day = query.has('before_day') ? '2026-03-28' : '2026-03-29'
    return Response.json({ history: [{ source, day }], next_day: query.has('before_day') ? null : day },
      { headers: { 'X-Market-View': 'analytics-history' } })
  })
  const signal = new AbortController().signal
  assert.deepEqual((await fetchHistory(true, params, signal)).map(row => row.source), ['all', 'all'])
  assert.ok(requests.every(q => q.get('pool') === '1' && !q.has('source')))
  assert.equal(requests[1].get('before_day'), '2026-03-29')
  params.set('source', 'address')
  assert.deepEqual((await fetchHistory(false, params, signal)).map(row => row.source), ['address', 'address'])
  assert.ok(requests.slice(2).every(q => !q.has('pool')))
  assert.ok(requests.every(q => q.get('type') === 'Office' && q.get('district') === 'Лозенец'))
  assert.ok(!params.has('pool') && !params.has('before_day'))
})

test('only reuses complete embedded comparisons for closed calendar ranges', async () => {
  const { previousActivity } = await import('../src/api/analytics.ts')
  const current = new URLSearchParams({ from: '2026-03-29T21:00:00Z', through: '2026-03-30T21:00:00Z' })
  const prior = new URLSearchParams({ from: '2026-03-28T22:00:00Z', through: current.get('from') })
  const snapshot = { daily: [], scan_days: [], previous_daily: [], previous_scan_days: [{ day: '2026-03-29' }] }
  assert.deepEqual(previousActivity(snapshot, current, prior), { daily: [], scan_days: snapshot.previous_scan_days })
  assert.equal(previousActivity({ ...snapshot, daily: Array(6000) }, current, prior), undefined)
  assert.equal(previousActivity({ ...snapshot, scan_days: Array(2999) }, current, prior), undefined)
  assert.equal(previousActivity({ ...snapshot, previous_daily: undefined }, current, prior), undefined)
  prior.set('through', '2026-03-29T17:00:00Z')
  assert.equal(previousActivity(snapshot, current, prior), undefined)
  prior.set('through', current.get('from'))
  current.delete('through')
  assert.equal(previousActivity(snapshot, current, prior), undefined)
})

test('history skips unsupported and incomplete snapshots, cancels stale queries, and keeps single-portal reads', async t => {
  const { effectScope, shallowRef, nextTick } = await import('vue')
  const { default: http } = await import('../src/api/httpClient.ts')
  const { useMarketHistory } = await import('../src/components/monitor/useMarketHistory.ts')
  const scope = effectScope()
  t.after(() => scope.stop())
  const requests = []
  t.mock.method(http, 'get', (path, signal) => new Promise(resolve => requests.push({ path, signal, resolve })))
  const query = shallowRef(new URLSearchParams({ location: 'mapped' }))
  const data = { scan_days: [{ day: '2026-05-01', portals: 1 }] }
  const history = scope.run(() => useMarketHistory(() => query.value, () => false, () => data,
    () => query.value.has('source') ? 1 : 5))
  assert.equal(history.status.value, 'unsupported')
  query.value = new URLSearchParams()
  await nextTick()
  assert.equal(history.status.value, 'empty')
  assert.equal(requests.length, 0)
  query.value = new URLSearchParams({ source: 'address' })
  await nextTick()
  assert.equal(history.status.value, 'loading')
  assert.equal(requests.length, 1)
  query.value = undefined
  await nextTick()
  assert.ok(requests[0].signal.aborted)
  requests[0].resolve(Response.json({ history: [{ source: 'address', day: '2026-05-01' }], next_day: null },
    { headers: { 'X-Market-View': 'analytics-history' } }))
  await flush()
  assert.equal(history.status.value, 'idle')
  assert.equal(history.pages.value, 0)
  assert.deepEqual(history.rows.value, [])
})

test('history renews the timeout per page and exposes only complete results after a retry', async t => {
  const { effectScope, nextTick } = await import('vue')
  const { default: http } = await import('../src/api/httpClient.ts')
  const { useMarketHistory } = await import('../src/components/monitor/useMarketHistory.ts')
  const scope = effectScope()
  t.after(() => scope.stop())
  const deadlines = []
  t.mock.method(AbortSignal, 'timeout', () => {
    const timer = new AbortController()
    deadlines.push(timer)
    return timer.signal
  })
  const requests = []
  t.mock.method(http, 'get', (_, signal) => new Promise(resolve => requests.push({ signal, resolve })))
  const page = (day, next_day = null) => Response.json({ history: [{ source: 'all', day }], next_day },
    { headers: { 'X-Market-View': 'analytics-history' } })
  const params = new URLSearchParams()
  const history = scope.run(() => useMarketHistory(() => params, () => false, () => ({}), () => 1))
  requests[0].resolve(page('2026-05-02', '2026-05-02'))
  await flush()
  assert.equal(history.pages.value, 1)
  assert.equal(history.status.value, 'loading')
  assert.deepEqual(history.rows.value, [])
  deadlines[0].abort()
  assert.ok(!requests[1].signal.aborted)
  deadlines[1].abort()
  assert.ok(requests[1].signal.aborted)
  requests[1].resolve(page('2026-05-01', '2026-05-01'))
  await flush()
  assert.equal(history.status.value, 'failed')
  assert.deepEqual(history.rows.value, [])
  assert.equal(requests.length, 2)

  history.reload()
  await nextTick()
  assert.equal(history.pages.value, 0)
  requests[2].resolve(page('2026-05-02', '2026-05-02'))
  await flush()
  requests[3].resolve(page('2026-05-01'))
  await flush()
  assert.equal(history.status.value, 'ready')
  assert.equal(history.pages.value, 2)
  assert.deepEqual(history.rows.value.map(row => row.day), ['2026-05-02', '2026-05-01'])
})

test('same-listing trends load on demand, survive reopening, and reject a newer market version', async t => {
  const { effectScope, shallowReactive, nextTick } = await import('vue')
  const { default: http } = await import('../src/api/httpClient.ts')
  const { useMarketTrends } = await import('../src/components/monitor/useMarketTrends.ts')
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = shallowReactive({ market: { version: 'a' }, sale: true,
    historyQuery: new URLSearchParams({ district: 'Лозенец', vat: 'included' }) })
  const calls = []
  const trends = [{ source: 'address', districts: [] }]
  t.mock.method(http, 'get', async path => {
    calls.push(new URL(path, 'http://localhost').searchParams)
    return Response.json({ version: 'a', trends }, { headers: { 'X-Market-View': 'analytics' } })
  })
  const state = scope.run(() => useMarketTrends(props))
  await flush()
  assert.equal(calls.length, 0)
  state.open.value = true
  await flush()
  assert.deepEqual(state.rows.value, trends)
  assert.deepEqual(Object.fromEntries(calls[0]), { district: 'Лозенец', vat: 'included', part: 'trends', view: 'analytics' })
  assert.equal(props.historyQuery.has('part'), false)
  state.open.value = false
  await nextTick()
  state.open.value = true
  await flush()
  assert.equal(calls.length, 1)
  props.market = { version: 'b' }
  await flush()
  assert.equal(state.status.value, 'stale')
  assert.equal(state.rows.value, undefined)
  props.market = { version: 'b', trends }
  await flush()
  assert.deepEqual(state.rows.value, trends)
  assert.equal(calls.length, 2)
})

test('limits paging to possible snapshot dates, keeps exact filter bounds and sends review data in a body', async t => {
  const { historyWindow } = await import('../src/api/analytics.ts')
  const { fetchHistory } = await import('../src/api/monitor.ts')
  const { default: http } = await import('../src/api/httpClient.ts')
  const params = new URLSearchParams({ from: '2025-01-01T22:00:00Z', through: '2026-01-01T22:00:00Z', reviewed: '["event"]' })
  const market = { scan_days: [
    { day: '2025-12-01', portals: 2 },
    { day: '2025-12-03', portals: 1 },
    { day: '2025-11-30', portals: 2 },
  ] }
  const bounds = historyWindow(params, market, 2)
  assert.deepEqual(bounds, { firstDay: '2025-11-30', beforeDay: '2025-12-02' })
  assert.deepEqual(historyWindow(params, { ...market, previous_scan_days: Array(2997) }, 2), {})
  const posts = []
  t.mock.method(http, 'post', async (path, body) => {
    posts.push({ path, body })
    return Response.json({ history: [{ source: 'all', day: '2025-11-30' }], next_day: '2025-11-30' },
      { headers: { 'X-Market-View': 'analytics-history' } })
  })
  await fetchHistory(true, params, new AbortController().signal, bounds)
  assert.deepEqual(posts, [{ path: '/api/sale-offers', body: {
    ...Object.fromEntries(params), pool: '1', view: 'analytics-history', before_day: '2025-12-02',
  } }])
  assert.equal(params.has('before_day'), false)
})

test('CSV preserves observed empty samples and distinguishes snapshot gaps from partial activity', () => {
  const days = ['2026-03-26', '2026-03-27', '2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31']
  const history = [
    { day: days[0], active: 12, n: 9, median: 450, reused: 5, observed_at: '2026-03-26T17:01:05Z' },
    { day: days[1], active: 0, n: 0, median: null, reused: 0, observed_at: '2026-03-27T18:00:00Z' },
    { day: days[2], active: null, n: 0, median: null, gap: 'sparse' },
    { day: days[3], active: null, n: 0, median: null, gap: 'scope' },
    { day: days[4], active: null, n: 0, median: null, gap: 'unsupported' },
  ]
  const rows = analyticsRows({
    scan_days: days.map((day, i) => ({ day, completed: 2, baselines: i === 3 ? 2 : i === 4 ? 1 : 0, portals: i === 5 ? 1 : 2 })),
  }, undefined, history, 'ready', 2)
  assert.deepEqual(rows.map(row => row.snapshot), ['observed', 'observed', 'sparse', 'scope', 'unsupported', 'missing'])
  assert.deepEqual(rows.map(row => row.n), [9, 0, null, null, null, null])
  assert.deepEqual(rows.map(row => row.cut), [0, 0, 0, null, 0, 0])
  assert.equal(rows[0].active, 12)
  assert.equal(rows[1].active, 0)
  assert.equal(rows[3].activity, 'baseline')
  assert.equal(rows[4].activity, 'partial')
  assert.equal(rows[5].activity, 'partial')
  const [header, ...records] = analyticsCsv(rows, true, 'address').split('\r\n')
  assert.match(header, /Snapshot status,Priced sample,Latest scan \(Europe\/Sofia\),Reused within active,Baseline scans,Activity coverage$/)
  assert.ok(records.every(row => row.split(',').length === header.split(',').length))
  assert.match(records[0], /,observed,9,2026-03-26T19:01:05\+02:00,5,0,observed$/)
  assert.match(records[1], /,observed,0,2026-03-27T20:00:00\+02:00,0,0,observed$/)
  assert.match(records[2], /,sparse,,,,0,observed$/)
  assert.match(records[4], /,unsupported,,,,1,partial$/)
  assert.match(records[5], /,missing,,,,0,partial$/)
})

test('Sofia scan timestamps preserve DST ambiguity and optional fields stay absent on older APIs', async () => {
  const { sofiaSnapshotTime, snapshotFields } = await import('../src/api/analytics.ts')
  assert.equal(sofiaSnapshotTime('2026-10-25T00:15:00Z'), '2026-10-25T03:15:00+03:00')
  assert.equal(sofiaSnapshotTime('2026-10-25T01:15:00Z'), '2026-10-25T03:15:00+02:00')
  assert.equal(sofiaSnapshotTime('2026-03-29T21:15:00Z'), '2026-03-30T00:15:00+03:00')
  for (const raw of [null, undefined, 'not a timestamp', '2026-03-29T10:00:00']) {
    assert.equal(sofiaSnapshotTime(raw), null)
  }
  const old = snapshotFields({ day: '2026-03-30', active: 10, median: 15, n: 6 })
  assert.equal(old.snapshot, 'observed')
  assert.equal(old.n, 6)
  assert.equal(old.reused, null)
  assert.equal(old.observed_at, null)
  const market = { scan_days: [{ day: '2026-03-30', completed: 1, portals: 1 }] }
  for (const [status, reason] of [['unsupported','unsupported'], ['idle','unavailable'], ['failed','failed'],
    ['loading','loading'], ['empty','missing']]) {
    const [row] = analyticsRows(market, undefined, [], status, 1)
    assert.equal(row.snapshot, reason)
    assert.equal(row.active, null)
    assert.equal(row.reused, null)
    assert.equal(row.cut, 0)
  }
})

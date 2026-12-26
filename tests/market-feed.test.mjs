import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'
import { deferMarketRequests } from './market-requests.mjs'
import { setImmediate as flush } from 'node:timers/promises'
import { effectScope, nextTick, ref } from 'vue'

register('./source-loader.mjs', import.meta.url)
const { default: http } = await import('../src/api/httpClient.ts')
const { useMarketFeed } =
  await import('../src/components/monitor/useMarketFeed.ts')
const { useMarketComparison } =
  await import('../src/components/monitor/useMarketComparison.ts')
const { monitorParams } = await import('../src/api/monitorLink.ts')
const { applyMarketPeriod, comparisonParams, marketRange } =
  await import('../src/api/marketPeriod.ts')

const now = Date.parse('2026-03-29T13:00:00Z')
const dates = { start: '2026-03-28', end: '2026-03-29' }

function periodQuery(period, analytics, range = dates) {
  const params = new URLSearchParams({ source: 'address' })
  applyMarketPeriod(params, period, range, analytics, now)
  return params
}

test('activity rolls by elapsed time while multi-day analytics starts at Sofia midnight', () => {
  assert.equal(periodQuery('7', false).get('from'), '2026-03-22T13:00:00.000Z')
  assert.equal(periodQuery('7', true).get('from'), '2026-03-22T22:00:00.000Z')
  assert.equal(
    periodQuery('today', true).get('from'),
    '2026-03-28T22:00:00.000Z',
  )
  assert.equal(marketRange(periodQuery('all', true), now), undefined)
  const rolling = periodQuery('1', true)
  const prior = comparisonParams(rolling, marketRange(rolling, now), '1', now)
  assert.equal(prior.get('from'), '2026-03-27T13:00:00.000Z')
  assert.equal(prior.get('through'), '2026-03-28T13:00:00.000Z')
  assert.equal(rolling.has('through'), false)
})

test('custom periods include the whole last Sofia day and compare only elapsed hours for today', () => {
  const current = periodQuery('custom', true)
  assert.deepEqual(marketRange(current, now), dates)
  assert.equal(current.get('through'), '2026-03-29T21:00:00.000Z')
  const prior = comparisonParams(current, dates, 'custom', now)
  assert.deepEqual(Object.fromEntries(prior), {
    source: 'address',
    from: '2026-03-25T22:00:00.000Z',
    through: '2026-03-27T13:00:00.000Z',
  })
  const autumn = { start: '2026-10-25', end: '2026-10-25' }
  const longDay = periodQuery('custom', true, autumn)
  assert.equal(longDay.get('from'), '2026-10-24T21:00:00.000Z')
  assert.equal(longDay.get('through'), '2026-10-25T22:00:00.000Z')
  const late = Date.parse('2026-10-25T21:55:00Z')
  assert.equal(
    comparisonParams(longDay, autumn, 'custom', late).get('through'),
    longDay.get('from'),
  )
})

function setup(t, viewName = 'inventory') {
  const scope = effectScope()
  t.after(() => scope.stop())
  const requests = deferMarketRequests(t, http)
  const options = {
    market: ref('rent'),
    view: ref(viewName),
    period: ref('1'),
    invalidDates: ref(false),
    query(view, at) {
      const params = monitorParams(options.market.value)
      applyMarketPeriod(
        params,
        options.period.value,
        dates,
        view === 'analytics',
        at,
      )
      return params
    },
    onPage: t.mock.fn(),
    onRefresh: t.mock.fn(),
  }
  const feed = scope.run(() => useMarketFeed(options))
  return { scope, requests, options, feed }
}

test('pagination stays with the last successful query after a failed retry and restarts on a new version', async (t) => {
  let at = now
  t.mock.method(Date, 'now', () => at)
  const { requests, options, feed } = setup(t)
  const pending = feed.refresh()
  requests[0].respond({
    version: 'a',
    offers: [{ offer_id: 1 }],
    next_offer: { after_id: '1' },
  })
  await pending
  at += 1000
  const retry = feed.refresh()
  requests[1].respond({}, 503)
  await retry
  assert.ok(feed.error.value)
  assert.equal(feed.loadedView.value, 'inventory')
  const more = feed.more()
  assert.equal(requests[2].query.from, requests[0].query.from)
  assert.equal(requests[2].query.after_id, '1')
  requests[2].respond({ version: 'b', offers: [{ offer_id: 2 }] })
  await flush()
  assert.equal(requests[3].query.after_id, undefined)
  assert.equal(requests[3].query.from, requests[1].query.from)
  assert.equal(feed.busy.value, true)
  requests[3].respond({ version: 'b', offers: [{ offer_id: 3 }] })
  await more
  assert.deepEqual(feed.data.value.offers, [{ offer_id: 3 }])
  assert.equal(feed.busy.value, false)
  assert.equal(feed.error.value, false)
  assert.equal(options.onRefresh.mock.callCount(), 2)
  assert.equal(options.onPage.mock.callCount(), 2)
})

test('filter changes discard late responses, coalesce refreshes and clear private results on access loss', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { feed, requests, scope, options } = setup(t)
  const first = feed.refresh()
  requests[0].respond({ version: 'a', next_event: { after_id: '12' } })
  await first
  const old = feed.more()
  feed.queueRefresh()
  assert.ok(requests[1].signal.aborted)
  assert.equal(feed.loadedView.value, undefined)
  assert.equal(feed.pageCursor.value, undefined)
  requests[1].respond({}, 403)
  await old
  assert.equal(feed.data.value.version, 'a')
  assert.ok(feed.busy.value)
  t.mock.timers.tick(180)
  feed.queueRefresh()
  t.mock.timers.tick(180)
  assert.equal(requests.length, 2)
  t.mock.timers.tick(40)
  requests[2].respond({}, 403)
  await flush()
  assert.equal(feed.data.value, undefined)
  assert.ok(feed.error.value)
  options.invalidDates.value = true
  feed.queueRefresh()
  t.mock.timers.tick(220)
  assert.equal(requests.length, 3)
  assert.equal(feed.busy.value, false)
  options.invalidDates.value = false
  const final = feed.refresh()
  scope.stop()
  assert.ok(requests[3].signal.aborted)
  requests[3].respond({ version: 'late' })
  await final
  assert.equal(feed.data.value, undefined)
})

test('a manual refresh supersedes a background version check and resets isolate markets', async (t) => {
  const original = globalThis.document
  globalThis.document = { hidden: false }
  t.after(() => {
    globalThis.document = original
  })
  const { requests, options, feed } = setup(t, 'summary')
  options.period.value = 'all'
  const first = feed.refresh()
  requests[0].respond({ version: 'a', active: 3 })
  await first
  const background = feed.resume()
  assert.equal(requests[1].query.view, 'version')
  const manual = feed.refresh()
  assert.ok(requests[1].signal.aborted)
  requests[2].respond({ version: 'b', active: 4 })
  await manual
  requests[1].respond({}, 401)
  await background
  assert.equal(feed.data.value.version, 'b')
  assert.equal(feed.error.value, false)
  const poll = feed.resume()
  requests[3].respond({ version: 'b', scan_status: { imot: 'running' } })
  await poll
  assert.equal(feed.data.value.active, 4)
  assert.equal(feed.data.value.scan_status.imot, 'running')
  options.market.value = 'houses'
  feed.reset()
  assert.equal(feed.data.value, undefined)
  const regional = feed.refresh()
  assert.equal(requests[4].path, '/api/sale-offers')
  assert.equal(requests[4].query.region, 'oblast')
  requests[4].respond({ version: 'c' })
  await regional
})

test('analytics reuses closed comparisons, cancels stale lookups and keeps request-only fields out of history', async (t) => {
  t.mock.method(Date, 'now', () => now + 86_400_000)
  const { scope, feed, requests, options } = setup(t, 'analytics')
  const comparison = scope.run(() => useMarketComparison(feed.analytics))
  comparison.compare.value = true
  options.period.value = 'custom'
  const first = feed.refresh()
  assert.equal(requests[0].query.part, 'overview')
  requests[0].respond({
    daily: [],
    scan_days: [],
    previous_daily: [],
    previous_scan_days: [],
    coverage: [],
  })
  await first
  await nextTick()
  assert.deepEqual(comparison.priorMarket.value, { daily: [], scan_days: [] })
  assert.equal(requests.length, 1)
  assert.equal(comparison.historyQuery.value.has('part'), false)
  assert.equal(comparison.priorHistoryQuery.value.has('part'), false)
  options.period.value = '1'
  const second = feed.refresh()
  requests[1].respond({ coverage: [] })
  await second
  await nextTick()
  assert.equal(requests[2].query.part, 'comparison')
  assert.ok(comparison.comparing.value)
  feed.queueRefresh()
  await nextTick()
  assert.ok(requests[2].signal.aborted)
  requests[2].respond({ coverage: [], daily: [] })
  await flush()
  assert.equal(comparison.priorHistoryQuery.value, undefined)
  assert.equal(comparison.priorMarket.value, undefined)
  assert.equal(comparison.comparing.value, false)
  assert.equal(comparison.comparisonFailed.value, false)
})

test('deadlines reject late success while user cancellation stays silent', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { feed, requests, options } = setup(t)
  const slow = feed.refresh()
  t.mock.timers.tick(8000)
  assert.ok(requests[0].signal.aborted)
  requests[0].respond({ version: 'late' })
  await slow
  assert.ok(feed.error.value)
  assert.equal(feed.busy.value, false)
  assert.equal(feed.data.value, undefined)

  options.view.value = 'analytics'
  const retry = feed.refresh()
  t.mock.timers.tick(8000)
  assert.equal(requests[1].signal.aborted, false)
  requests[1].respond({ version: 'ok' })
  await retry
  assert.equal(feed.error.value, false)
  assert.equal(feed.data.value.version, 'ok')
})

test('an empty prior window at Sofia midnight leaves the main analytics available', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-03-28T22:00:00Z'))
  const { scope, feed, requests, options } = setup(t, 'analytics')
  options.period.value = 'today'
  const comparison = scope.run(() => useMarketComparison(feed.analytics))
  comparison.compare.value = true
  const load = feed.refresh()
  requests[0].respond({ version: 'current' })
  await load
  await nextTick()
  assert.equal(requests.length, 1)
  assert.equal(comparison.comparisonFailed.value, true)
  assert.equal(feed.error.value, false)
  assert.equal(feed.data.value.version, 'current')
})

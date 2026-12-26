import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'
import { effectScope, ref } from 'vue'

register('./source-loader.mjs', import.meta.url)
const { default: http } = await import('../src/api/httpClient.ts')
const { useMarketAlerts } =
  await import('../src/components/monitor/useMarketAlerts.ts')
const { defaults } = await import('../src/api/monitor.ts')

function alerts(t, preferences = {}, marketName = 'rent') {
  const scope = effectScope()
  t.after(() => scope.stop())
  const market = ref(marketName)
  const previous = ref(Date.parse('2026-03-26T14:00:00Z'))
  const prefs = ref({
    stars: ['address:1'],
    searches: [],
    alerts: 'live',
    ...preferences,
  })
  return {
    scope,
    prefs,
    market,
    previous,
    ...scope.run(() => useMarketAlerts(market, prefs, previous)),
  }
}

function response(ids, next_event) {
  return Response.json(
    { events: ids.map((id) => ({ id })), next_event },
    { headers: { 'X-Market-View': 'activity' } },
  )
}

test('daily alerts hold the window across pages and resume on the next Sofia day', async (t) => {
  const start = Date.parse('2026-03-29T20:55:00Z')
  let now = start
  t.mock.method(Date, 'now', () => now)
  const { prefs, previous, refreshAlerts } = alerts(
    t,
    { alerts: 'daily', pending: ['old'] },
    'houses',
  )
  const cursor = { after_time: '2026-03-29T13:00:00Z', after_id: '13' }
  const calls = []
  t.mock.method(http, 'post', async (path, body) => {
    calls.push({ path, body })
    return calls.length === 1
      ? response(['old', 'a'], cursor)
      : response(['a', 'b'])
  })

  await refreshAlerts()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, '/api/sale-offers')
  assert.deepEqual(calls[0].body, {
    view: 'activity',
    region: 'oblast',
    type: 'Houses',
    stars: '["address:1"]',
    searches: '[]',
    published_from: new Date(previous.value).toISOString(),
    published_through: new Date(start).toISOString(),
  })
  assert.deepEqual(prefs.value.pending, ['old', 'a'])
  assert.deepEqual(prefs.value.alertCursor, cursor)
  assert.equal(prefs.value.digestDate, undefined)

  // A new visit between pages must not change the query window.
  previous.value = start
  now += 60_000
  await refreshAlerts()
  assert.deepEqual(calls[1].body, { ...calls[0].body, ...cursor })
  assert.deepEqual(prefs.value.pending, ['old', 'a', 'b'])
  assert.equal(prefs.value.alertCursor, undefined)
  assert.equal(prefs.value.alertThrough, undefined)
  assert.equal(prefs.value.alertSince, start)
  assert.equal(prefs.value.digestDate, '2026-03-29')
  await refreshAlerts()
  assert.equal(calls.length, 2)

  now = Date.parse('2026-03-29T21:00:00Z')
  await refreshAlerts()
  assert.equal(calls.length, 3)
  assert.equal(calls[2].body.published_from, new Date(start).toISOString())
  assert.equal(prefs.value.digestDate, '2026-03-30')
})

test('disabled and empty rules skip alerts, and failures preserve a saved search checkpoint', async (t) => {
  const { prefs, refreshAlerts } = alerts(t, {
    alerts: 'off',
    alertSince: 1000,
  })
  const post = t.mock.method(http, 'post', async () => {
    throw Error('Offline')
  })
  await refreshAlerts()
  prefs.value.alerts = 'live'
  prefs.value.stars = []
  await refreshAlerts()
  assert.equal(post.mock.callCount(), 0)
  prefs.value.searches.push({
    name: 'Private',
    filters: { ...defaults(), type: 'Shop' },
  })
  await refreshAlerts()
  assert.equal(prefs.value.alertSince, 1000)
  assert.equal(prefs.value.pending, undefined)
  post.mock.mockImplementation(async () => response(['retry']))
  await refreshAlerts()
  assert.equal(post.mock.callCount(), 2)
  const [path, body] = post.mock.calls[1].arguments
  assert.equal(path, '/api/rental-offers')
  assert.equal(body.published_from, new Date(1000).toISOString())
  assert.equal(JSON.parse(body.searches)[0].type, 'Shop')
  assert(!body.searches.includes('Private'))
  assert.deepEqual(prefs.value.pending, ['retry'])
})

test('replaced preferences, resets and disposal discard late requests without blocking new alerts', async (t) => {
  const { prefs, market, scope, refreshAlerts, resetAlerts } = alerts(t)
  const requests = []
  t.mock.method(
    http,
    'post',
    (_, __, signal) =>
      new Promise((resolve) => requests.push({ signal, resolve })),
  )
  const initial = prefs.value
  const first = refreshAlerts()
  await refreshAlerts()
  assert.equal(requests.length, 1)
  prefs.value = { ...initial, pending: ['saved'] }
  assert(requests[0].signal.aborted)
  const second = refreshAlerts()
  requests[0].resolve(response(['stale']))
  await first
  assert.equal(initial.pending, undefined)
  assert.deepEqual(prefs.value.pending, ['saved'])
  await refreshAlerts()
  assert.equal(requests.length, 2)
  resetAlerts()
  assert(requests[1].signal.aborted)
  requests[1].resolve(response(['reset']))
  await second
  assert.deepEqual(prefs.value.pending, [])

  const third = refreshAlerts()
  market.value = 'sale'
  assert(requests[2].signal.aborted)
  requests[2].resolve(response(['other-market']))
  await third
  const fourth = refreshAlerts()
  scope.stop()
  assert(requests[3].signal.aborted)
  requests[3].resolve(response(['closed']))
  await fourth
  assert.deepEqual(prefs.value.pending, [])
  assert.equal(prefs.value.digestDate, undefined)
})

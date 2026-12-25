import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
register('./source-loader.mjs', import.meta.url)
const { defaults, watchFilters, matchesSearch } = await import('../src/api/monitor.ts')
const { makeBrief, briefError, useBriefReview } = await import('../src/components/monitor/searchBrief.ts')
const { useReview } = await import('../src/components/monitor/useReview.ts')
const { userProfile } = await import('../src/services/auth.ts')

function search() {
  return makeBrief(
    'Our branch',
    {
      ...defaults(),
      type: 'Shop',
      source: 'address',
      district: 'Център',
      min: '90',
      max_area: '150',
      min_price: '900',
      max: '2200',
      rate: '15',
      min_rate: '10',
      vat: 'included',
    },
    ['Лозенец', 'Centre'],
    'Bakery',
    'Window display',
  )
}

test('the watchlist ORs selected districts with the full search while keeping private text local', () => {
  const brief = search()
  assert.deepEqual(brief.districts, ['Лозенец', 'Център'])
  const params = new URLSearchParams()
  watchFilters(params, ['imot:2'], [brief])
  assert.equal(params.get('stars'), '["imot:2"]')
  const rules = JSON.parse(params.get('searches'))
  assert.deepEqual(
    rules,
    brief.districts.map((district) => ({
      source: 'address',
      type: 'Shop',
      district,
      location: '',
      query: '',
      polygon: [],
      vat: 'included',
      max: 2200,
      min: 90,
      max_area: 150,
      min_price: 900,
      rate: 15,
      min_rate: 10,
    })),
  )
  assert.doesNotMatch(params.get('searches'), /Bakery|Window display|Our branch/)
  const ad = {
    property_type: 'Магазин',
    source: 'address',
    price_eur: 1200,
    price_per_sqm: 12,
    area_sqm: 100,
    vat: 'included',
  }
  for (const neighborhood of ['Center', 'Лозенец']) assert(matchesSearch({ ...ad, neighborhood }, brief))
  assert(!matchesSearch({ ...ad, neighborhood: 'Изток' }, brief))
  assert(!matchesSearch({ ...ad, neighborhood: 'Лозенец', price_eur: 2250 }, brief))
  assert(!matchesSearch({ ...ad, neighborhood: 'Лозенец', vat: 'excluded' }, brief))
  const legacy = { name: 'Old', filters: { ...defaults(), district: 'Център' } }
  assert(matchesSearch({ ...ad, neighborhood: 'Centre' }, legacy))
  assert(!matchesSearch({ ...ad, neighborhood: 'Лозенец' }, legacy))
})

test('duplicating an area search preserves its polygon and refuses oversized or invalid rules', () => {
  const filters = {
    ...defaults(),
    polygon: [
      [1, 2],
      [4, 5],
      [6, 7],
    ],
  }
  const brief = makeBrief('Area', filters, [], '', '')
  filters.polygon[1][0] = 15
  assert.equal(brief.filters.polygon[1][0], 4)
  const zero = makeBrief('Zero', { ...defaults(), max: 0 }, [], '', '')
  assert(!matchesSearch({ price_eur: 1 }, zero))
  const params = new URLSearchParams()
  watchFilters(params, [], [zero])
  assert.equal(JSON.parse(params.get('searches'))[0].max, 0)
  assert.equal(briefError(Array(24).fill(search()), search()), '')
  assert(briefError(Array(25).fill(search()), search()))
  assert(briefError([], { ...brief, filters: { ...defaults(), query: 'ж'.repeat(12000) } }))
  assert(briefError([], { ...brief, filters: { ...defaults(), min: 101, max_area: 100 } }))
})

const ad = (offer_id) => ({ source: 'address', offer_id })
const event = (n) => ({ ...ad(1), id: String(n), kind: 'terms_changed' })
const next = { after_time: '2026-03-17T00:00:00Z', after_id: '41234' }
const page = { version: 'v1', covered: true, counts: {}, active: 72, events: [], offers: [] }

test('a fixed publication window spans every change and inventory page without advancing on read', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const brief = search()
  brief.reviewedThrough = Date.now() - 86400000
  const checkpoint = brief.reviewedThrough
  const requests = []
  const pages = [
    {
      ...page,
      counts: { terms_changed: 9 },
      events: Array.from({ length: 8 }, (_, i) => event(i)),
      offers: [ad(1)],
      next_event: next,
    },
    { ...page, events: [event(8)], offers: [ad(1)] },
    {
      ...page,
      offers: Array.from({ length: 50 }, (_, i) => ad(i)),
      next_offer: { after_source: 'address_sale', after_offer: '49' },
    },
    { ...page, offers: Array.from({ length: 22 }, (_, i) => ad(i + 50)) },
  ]
  const review = scope.run(() =>
    useBriefReview(brief, true, async (sale, view, params) => {
      requests.push({ sale, view, params })
      return pages.shift()
    }),
  )
  await review.load('summary')
  const through = review.through.value
  assert.equal(review.rows.value.length, 8)
  assert.equal(review.total.value, 9)
  assert.equal(review.active.value, 72)
  assert(!review.canReview.value)
  await review.load('activity')
  assert.equal(review.rows.value.length, 9)
  assert(review.canReview.value)
  await review.load('inventory')
  await review.load('inventory')
  assert.equal(review.inventory.value.length, 72)
  assert.equal(brief.reviewedThrough, checkpoint)
  assert.deepEqual(
    requests.map((r) => r.view),
    ['summary', 'activity', 'inventory', 'inventory'],
  )
  for (const { sale, view, params } of requests) {
    assert(sale)
    assert.equal(params.get('source'), 'address')
    assert.equal(JSON.parse(params.get('searches')).length, 2)
    assert.equal(params.get('from'), null)
    if (view === 'inventory') assert(!params.has('published_from'))
    else {
      assert.equal(Date.parse(params.get('published_from')), checkpoint)
      assert.equal(Date.parse(params.get('published_through')), through)
    }
  }
  assert.equal(requests[1].params.get('after_id'), '41234')
  assert.equal(requests[3].params.get('after_offer'), '49')
})

test('absent coverage, baseline scans, duplicate or incomplete data and version changes cannot hide updates', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const brief = search()
  const head = { ...page, counts: { terms_changed: 2 }, events: [event(1)], offers: [ad(1)], next_event: next }
  for (const response of [
    [{ ...page, covered: false }],
    [{ ...page, baseline_only: true }],
    [{ ...head, next_event: null }],
    [head, { ...head, next_event: null }],
    [head, { ...page, version: 'v2', offers: [ad(1)], events: [event(2)] }],
    [head, null],
  ]) {
    const review = scope.run(() =>
      useBriefReview(brief, false, async () => {
        const result = response.shift()
        if (!result) throw Error('Offline')
        return result
      }),
    )
    await review.load('summary')
    if (review.afterEvent.value) await review.load('activity')
    assert(!review.canReview.value)
    assert.equal(brief.reviewedThrough, undefined)
  }
  const quiet = scope.run(() => useBriefReview(brief, false, async () => page))
  await quiet.load('summary')
  assert.equal(quiet.total.value, 0)
  assert(quiet.canReview.value)
})

test('a closed brief discards late results even when the data source ignores cancellation', async () => {
  const scope = effectScope()
  let complete
  const review = scope.run(() =>
    useBriefReview(
      search(),
      false,
      () =>
        new Promise((resolve) => {
          complete = resolve
        }),
    ),
  )
  const pending = review.load('summary')
  scope.stop()
  complete(page)
  await pending
  assert(!review.summary.value)
  assert(!review.canReview.value)
})

test('existing searches inherit the last visit once and account and market switches isolate private briefs', (t) => {
  const store = new Map()
  store.set(
    'lonctus.monitor.v1.one@example.test.rent',
    JSON.stringify({
      searches: [{ name: 'Legacy', filters: defaults() }],
      last: 1000,
    }),
  )
  const scope = effectScope()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const browser = new EventTarget()
  globalThis.window = browser
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
    },
  })
  t.after(() => {
    scope.stop()
    userProfile.value = null
    delete globalThis.window
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  userProfile.value = { id: 'one', email: 'one@example.test' }
  const market = ref('rent')
  const { prefs } = scope.run(() => useReview(market))
  assert.equal(prefs.value.searches[0].since, 1000)
  prefs.value.last = 2000
  prefs.value.searches.push(search())
  market.value = 'sale'
  assert.deepEqual(prefs.value.searches, [])
  prefs.value.stars.push('imot:7')
  prefs.value.notes['imot:7'] = 'city'
  market.value = 'houses'
  assert.deepEqual(prefs.value.stars, [])
  assert.deepEqual(prefs.value.notes, {})
  prefs.value.notes['imot:7'] = 'house'
  prefs.value.alerts = 'daily'
  prefs.value.reviewed.push('cut:12')
  market.value = 'sale'
  assert.equal(prefs.value.notes['imot:7'], 'city')
  assert.equal(prefs.value.alerts, 'off')
  assert.deepEqual(prefs.value.reviewed, [])
  market.value = 'houses'
  assert.equal(prefs.value.notes['imot:7'], 'house')
  assert.deepEqual(prefs.value.reviewed, ['cut:12'])
  userProfile.value = { id: 'two' }
  assert.deepEqual(prefs.value.notes, {})
  market.value = 'rent'
  assert.deepEqual(prefs.value.searches, [])
  userProfile.value = { id: 'one', email: 'new@example.test' }
  assert.equal(prefs.value.searches[0].since, 1000)
  assert.equal(prefs.value.searches[1].requirements, 'Window display')
  const key = 'lonctus.monitor.v2.one.rent'
  const elsewhere = JSON.parse(store.get(key))
  elsewhere.searches[1].reviewedThrough = 3000
  store.set(key, JSON.stringify(elsewhere))
  browser.dispatchEvent(Object.assign(new Event('storage'), { key }))
  prefs.value.last = 4000
  assert.equal(JSON.parse(store.get(key)).searches[1].reviewedThrough, 3000)
  userProfile.value = null
  assert.deepEqual(prefs.value.searches, [])
  browser.dispatchEvent(Object.assign(new Event('storage'), { key }))
  assert.deepEqual(prefs.value.searches, [])
})

import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { marketSummary, defaults, marketFilters, matches, watchFilters } = await import('../src/api/monitor.ts')
const { timeOnMarket } = await import('../src/api/adresLocations.ts')
const { readMonitor, monitorQuery } = await import('../src/api/monitorLink.ts')
const { offerLocation, offerObservation, offerTerms } = await import('../src/components/monitor/offerEvidence.ts')
const { lang } = await import('../src/language.ts')

test('inventory total is independent of the eight-event preview, repeated edits, and withdrawals', () => {
  for (const n of [0, 1, 8]) {
    const data = {
      active: 100, unplaced: 60, covered: true, counts: { cut: 17, withdrawn: 1 },
      offers: [{ lifecycle: 'withdrawn' }].slice(0, n),
      events: Array.from({ length: n }, () => ({ kind: 'price_changed', offer_id: 1 })),
    }
    const { active, unplaced, metrics } = marketSummary(data)
    assert.equal(active, 100)
    assert.equal(unplaced, 60)
    assert.deepEqual(Object.fromEntries(metrics.map(m => [m.id, m.count])),
      { new: 0, cut: 17, increase: 0, withdrawn: 1, relisted: 0 })
  }
})

test('zero matches, quiet scans, missing values, baselines and no coverage are distinct', () => {
  const first = marketSummary({ covered: true, baseline_only: true, counts: { cut: 2 } })
  assert.equal(first.metrics.find(m => m.id === 'cut').count, 2)
  assert.equal(first.metrics.find(m => m.id === 'new').count, null)
  const quiet = marketSummary({ active: 0, unplaced: 0, covered: true, counts: {} })
  assert.equal(quiet.active, 0)
  assert.equal(quiet.unplaced, 0)
  assert(quiet.metrics.every(m => m.count === 0))
  assert.equal(marketSummary({}).active, null)
  assert.equal(marketSummary({ active: 30, unplaced: 31 }).unplaced, null)
  for (const sample of [
    { covered: false, counts: {} }, { covered: true, baseline_only: true, counts: {} },
    { covered: true }, { counts: {} },
  ]) {
    const result = marketSummary({ active: 691, unplaced: 669, ...sample })
    assert.equal(result.active, 691)
    assert(result.metrics.every(m => m.count === null))
  }
})

test('commercial filters round-trip a district-only shop in inventory and saved searches', () => {
  const q = { type: 'Shop', min: '50', max_area: '150', max: '2000', vat: 'excluded', district: 'Център' }
  const state = readMonitor({ market: 'rent', ...q }, Date.now())
  const offer = { property_type: 'Магазин', neighborhood: 'Център', price_eur: 2000, area_sqm: 150, vat: 'excluded' }
  assert(matches(offer, state.filters))
  assert(!matches({ ...offer, area_sqm: 151 }, state.filters))
  assert(!matches({ ...offer, vat: 'unknown' }, state.filters))
  assert(matches(offer, { ...defaults(), type: 'Shop', location: 'none' }))
  assert.deepEqual(monitorQuery(state, 'inventory'), { market: 'rent', ...q })
  assert.deepEqual(Object.fromEntries(marketFilters(state.filters)), q)
  const params = new URLSearchParams()
  watchFilters(params, [], [state])
  assert.equal(JSON.parse(params.get('searches'))[0].max_area, 150)
})

test('time on market uses confirmed observations, independent of price history and withdrawal', () => {
  lang.value = 'en'
  const first_seen = '2026-03-28T10:00:00+02:00'
  const offer = {
    first_seen, scraped_at: '2026-04-09T12:00:00+03:00', lifecycle: 'active',
    history: [{ observed_at: '2025-11-01T10:00:00Z', baseline: true }],
    asking: { first_at: '2026-04-05T09:00:00Z' },
  }
  const span = { label: 'Time on market · 12 days tracked', firstSeen: first_seen }
  assert.deepEqual(timeOnMarket(offer), span)
  assert.deepEqual(timeOnMarket({ ...offer, missing_count: 2 }), span)
  assert.deepEqual(timeOnMarket({ ...offer, lifecycle: 'withdrawn' }), span)
  const label = scraped_at => timeOnMarket({ first_seen, scraped_at }).label
  assert.equal(label(first_seen), 'Time on market · Seen once')
  // At the spring clock change, the same local hour a day later is only 23 hours away.
  assert.equal(label('2026-03-29T10:00:00+03:00'), 'Time on market · Under 1 day tracked')
  assert.equal(label('2026-03-29T11:00:00+03:00'), 'Time on market · 1 day tracked')
  lang.value = 'bg'
  assert.equal(label('2026-03-29T11:00:00+03:00'), 'На пазара · 1 ден по наши данни')
  assert.equal(timeOnMarket(offer).label, 'На пазара · 12 дни по наши данни')
})

test('time on market is unknown for snapshots, older responses and invalid intervals', () => {
  lang.value = 'en'
  const at = '2026-12-19T13:00:00Z'
  for (const offer of [
    { first_seen: null, scraped_at: at, lifecycle: 'historical' }, { scraped_at: at },
    { first_seen: at }, { first_seen: 'invalid', scraped_at: at },
    { first_seen: at, scraped_at: 'invalid' }, { first_seen: at, scraped_at: '2026-12-19T12:59:59Z' },
  ]) {
    assert.deepEqual(timeOnMarket(offer), { label: 'Time on market · No data', firstSeen: null })
  }
})

test('last seen remains distinct from source health, portal timestamps, and a missed listing', () => {
  lang.value = 'en'
  const now = Date.parse('2026-12-19T13:00:00Z')
  const offer = { source: 'address', lifecycle: 'active', scraped_at: '2026-12-17T09:00:00Z', missing_count: 1 }
  const market = { clocks: { address: '2026-12-19T08:00:00Z' }, scan_status: { address: 'complete' } }
  const observation = offerObservation(offer, market, false, now)
  assert.equal(observation.missing, true)
  assert.match(observation.lastSeen, /17 Dec 2026/)
  assert.equal(observation.clock, market.clocks.address)
  assert.equal(observation.warning, '')
  assert.equal(offerObservation(offer, market, true, now).warning, 'Portal overdue')
  assert.equal(offerObservation(offer, market, false, now + 86400000).warning, '', 'the weekend has no scheduled rental scan')
  assert.equal(offerObservation(offer, market, false, now + 2 * 86400000).warning, 'Portal overdue')
  market.scan_status.address = 'failed'
  assert.equal(offerObservation(offer, market, true, now).warning, 'Portal scan failed')
  const unknown = offerObservation({ source: 'imot', scraped_at: 'invalid' }, market, true, now)
  assert.equal(unknown.warning, 'No completed scan')
  assert.equal(unknown.lastSeen, null)
})

test('show precision and comparable terms in Bulgarian and English without turning a range into a rate', () => {
  const offer = { lat: null, lng: null, neighborhood: 'Център', area_sqm: 100, price_eur: 1250,
    floor: 0, price_per_sqm: 12.5, vat: 'excluded' }
  lang.value = 'bg'
  assert.equal(offerLocation(offer), 'Само квартал')
  assert.equal(offerLocation({ ...offer, neighborhood: 'Своге' }, true), 'Само населено място')
  assert.match(offerTerms(offer, false), /м²\/мес.*Без ДДС.*Етаж 0/)
  lang.value = 'en'
  assert.equal(offerTerms(offer, false), '€12.5/m²/mo · VAT excluded · Floor 0')
  assert.equal(offerTerms(offer, true), '€12.5/m² · VAT excluded · Floor 0')
  for (const variant of [{ price_from: true }, { area_max_sqm: 150 }, { price_usd: 100 }, { area_sqm: null }])
    assert.doesNotMatch(offerTerms({ ...offer, ...variant }, false), /m²/)
  assert.equal(offerLocation({ ...offer, hiddenPin: 'Invalid portal coordinates' }), 'Neighborhood only')
  assert.equal(offerLocation({ ...offer, neighborhood: 'София' }), 'Location unknown')
  const pinned = { ...offer, lat: 42.7, lng: 23.3 }
  assert.equal(offerLocation(pinned), 'Approximate portal pin')
  assert.equal(offerLocation({ ...pinned, resolution: { status: 'building_confirmed' } }), 'Confirmed building')
})

test('private follow-ups survive reloads and stay separate by user, market and portal', async t => {
  const { effectScope, ref } = await import('vue')
  const { userProfile } = await import('../src/services/auth.ts')
  const { useFollowUps } = await import('../src/components/monitor/useFollowUps.ts')
  const { localDay } = await import('../src/api/monitor.ts')
  const values = new Map()
  const market = ref('rent')
  const scope = effectScope()
  const storage = globalThis.localStorage
  const browser = globalThis.window
  t.after(() => {
    scope.stop()
    userProfile.value = null
    globalThis.localStorage = storage
    globalThis.window = browser
  })
  globalThis.window = new EventTarget()
  globalThis.localStorage = {
    getItem: id => values.get(id),
    setItem: (id, value) => values.set(id, value),
  }
  userProfile.value = { id: 'alice' }
  const { queue, schedule, finish, failed } = scope.run(() => useFollowUps(market))
  const shop = { source: 'address', offer_id: 7, property_type: 'Магазин', neighborhood: 'Център' }
  const today = localDay(Date.parse('2026-12-23T22:15:00Z'))
  assert.equal(today, '2026-12-24')
  schedule(shop, 'call', today)
  schedule({ ...shop, source: 'imot' }, 'check', '2026-12-25')
  schedule(shop, 'visit', '2026-12-26')
  assert.deepEqual(queue.value.map(task => [task.id, task.action, task.type]),
    [['imot:7', 'check', 'Shop'], ['address:7', 'visit', 'Shop']])
  schedule(shop, 'call', '2026-02-31')
  assert.equal(queue.value[1].due, '2026-12-26')
  market.value = 'sale'
  assert.deepEqual(queue.value, [])
  schedule(shop, 'call', today)
  market.value = 'houses'
  assert.deepEqual(queue.value, [])
  schedule({ ...shop, property_type: 'Къща', neighborhood: 'Своге' }, 'visit', today)
  market.value = 'sale'
  assert.equal(queue.value[0].action, 'call')
  market.value = 'houses'
  assert.equal(queue.value[0].district, 'Своге')
  market.value = 'rent'
  userProfile.value = { id: 'bob' }
  assert.deepEqual(queue.value, [])
  userProfile.value = { id: 'alice' }
  assert.equal(queue.value.length, 2)
  finish('address:7')
  const reloaded = scope.run(() => useFollowUps(market))
  assert.deepEqual(reloaded.queue.value.map(item => item.id), ['imot:7'])
  const state = readMonitor({ offer: 'imot:7' }, Date.now())
  assert.deepEqual(monitorQuery({ ...state, queue: queue.value }, 'watchlist'), { market: 'rent', offer: 'imot:7' })
  globalThis.localStorage.setItem = () => { throw Error('Storage disabled') }
  finish('imot:7')
  assert.equal(failed.value, true)
  assert.equal(queue.value.length, 1)
  values.clear()
  window.dispatchEvent(Object.assign(new Event('storage'), { key: null }))
  assert.deepEqual(queue.value, [])
})

test('asking comparisons use only the latest comparable period and count Sofia calendar days', async () => {
  const { askingChange } = await import('../src/components/monitor/offerEvidence.ts')
  const asking = {
    first_at: '2026-03-28T22:00:00Z', last_at: '2026-03-29T21:00:00Z',
    first_eur: 1200, last_eur: 1050, first_cut_at: '2026-03-29T20:50:00Z', cuts: 1, rises: 0,
  }
  const offer = { price_eur: 1050, asking, history: [{ price_eur: 800, baseline: true }] }
  lang.value = 'en'
  assert.deepEqual(askingChange(offer, false), {
    first: '€1,200/mo', last: '€1,050/mo', net: '−€150/mo (−12.5%)', days: 1, firstCutDays: 0,
  })
  const reversed = { ...offer, price_eur: 1200, asking: { ...asking, last_eur: 1200, rises: 1 } }
  assert.equal(askingChange(reversed, true).net, 'Unchanged')
  assert.equal(askingChange(reversed, true).firstCutDays, 0)
  const rise = { ...offer, price_eur: 1320, asking: { ...asking, last_eur: 1320, rises: 1, cuts: 0, first_cut_at: null } }
  assert.equal(askingChange(rise, true).net, '+€120 (+10%)')
  assert.equal(askingChange(rise, true).firstCutDays, null)
  for (const variant of [{ asking: null }, { asking: { ...asking, first_at: asking.last_at } },
    { price_eur: 99 }, { price_usd: 100 }, { area_max_sqm: 100 }, { price_from: true }]) {
    assert.equal(askingChange({ ...offer, ...variant }, false), undefined)
  }
  lang.value = 'bg'
  assert.match(askingChange(offer, false).net, /−€150\/мес.*−12,5%/)
})

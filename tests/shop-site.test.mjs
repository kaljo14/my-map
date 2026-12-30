import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'

register('./source-loader.mjs', import.meta.url)
const { askingSnapshot, shopSearch, shopTargets, readShopFinder, readSite, signature, siteFor, validSite, siteMap } = await import('../src/components/monitor/shopSite.ts')
const { useShopSites } = await import('../src/components/monitor/useShopSites.ts')
const { userProfile } = await import('../src/services/auth.ts')
const { marketFilters, matches, sameComparison } = await import('../src/api/monitor.ts')
const { readMonitor, readPoints } = await import('../src/api/monitorLink.ts')

const offer = { source: 'imot', offer_id: 1234, property_type: 'Магазин', neighborhood: 'Център',
  area_sqm: 100, floor: 1, price_eur: 2000, url: 'https://www.imot.bg/example' }
const pin = { id: 'imot:1234', district: offer.neighborhood, evidence: 'visit', lat: 42.693, lng: 23.322,
  savedAt: '2026-12-24T08:30:00Z', signature: signature(offer), asking: askingSnapshot(offer) }

test('a shop search keeps unplaced inventory and the inclusive rent and size bounds', () => {
  const exact = shopSearch(100, 0, 2000, 'Център')
  const query = Object.fromEntries(marketFilters(exact))
  assert.deepEqual(query, { type: 'Shop', district: 'Център', max: '2000', min: '100', max_area: '100' })
  assert.deepEqual(readMonitor(query, Date.now()).filters, exact)
  assert(matches(offer, exact))
  for (const change of [{ price_eur: 2001 }, { area_sqm: 99 }, { area_sqm: 101 }, { property_type: 'Офис' }])
    assert(!matches({ ...offer, ...change }, exact))
  for (const tolerance of [10, 20, 30]) {
    const range = shopSearch(100, tolerance, 2000, '')
    assert(matches({ ...offer, area_sqm: 100 - tolerance }, range))
    assert(matches({ ...offer, area_sqm: 100 + tolerance }, range))
    assert(!matches({ ...offer, area_sqm: 101 + tolerance }, range))
  }
  assert.equal(shopSearch(87, 20, 1300, '').min, '69.6')
  for (const args of [[0,0,500], [1.1,10,50], [100,50,100], [100,0,0], [100001,0,10], [50,10,Infinity]])
    assert.equal(shopSearch(...args, ''), undefined)
})

test('dedicated shop links keep only rental shop search criteria and the open offer', () => {
  const filters = shopSearch(87, 20, 1300, 'Лозенец')
  const state = readShopFinder({
    ...Object.fromEntries(marketFilters(filters)), offer: 'imot:1234', market: 'sale', houses: 'all',
    type: 'Office', source: 'address', location: 'mapped', show: 'changes', watched: '1', period: 'custom',
  }, Date.now())
  assert.equal(state.market, 'rent')
  assert.equal(state.houseArea, '')
  assert.equal(state.inventory, true)
  assert.equal(state.watched, false)
  assert.equal(state.selected, 'imot:1234')
  assert.deepEqual(state.filters, filters)
  assert.deepEqual(shopTargets(state.filters), { area: 87, tolerance: 20, budget: 1300, district: 'Лозенец' })
})

test('invalid shop ranges use the displayed defaults and never broaden to other property types', () => {
  for (const q of [{}, { min: '2', max_area: '1', max: '1' }, { min: '10', max_area: '10', max: ['1', '2'] }]) {
    const state = readShopFinder(q, Date.now())
    assert.equal(state.market, 'rent')
    assert.deepEqual(state.filters, shopSearch(100, 0, 2000, ''))
  }
})

test('coordinates accept decimal commas and never fall back to a district or city centre', () => {
  assert.deepEqual(readSite(' 42,693 ', '23.322'), { lat: 42.693, lng: 23.322 })
  for (const pair of [['', ''], ['23.33','42.67'], ['42.69','23.601'], ['42e0','23.3'], ['42.7','NaN'], ['42.6','23.']])
    assert.equal(readSite(...pair), undefined)
})

test('a private pin survives price edits only while the ad and physical details still match', () => {
  assert(validSite(pin))
  assert.equal(siteFor([pin], { ...offer, price_eur: 1800 }), pin)
  assert.equal(pin.asking.price_eur, 2000)
  assert(!validSite({ ...pin, asking: { price_eur: 'oops' } }))
  for (const update of [{ source: 'address' }, { offer_id: 2 }, { area_sqm: 110 }, { floor: 0 },
    { neighborhood: 'Лозенец' }, { url: 'https://www.imot.bg/different' }])
    assert.equal(siteFor([pin], { ...offer, ...update }), undefined)
  for (const change of [{ id: 'invalid:1234' }, { id: 'imot:12:34' }, { evidence: 'verified' }, { lat: NaN }, { savedAt: '' }])
    assert(!validSite({ ...pin, ...change }))
})

test('map links carry only the selected coordinates and display settings for up to five pins', () => {
  assert.equal(siteMap([pin]).query.compare, undefined)
  assert.equal(siteMap([]), undefined)
  assert.equal(siteMap(Array(6).fill(pin)), undefined)
  assert.equal(siteMap([pin, { ...pin, lat: 12 }]), undefined)
  for (const n of [2, 5]) {
    const pins = Array.from({ length: n }, (_, i) => ({ ...pin, lng: pin.lng + i / 100 }))
    const link = siteMap(pins)
    assert.equal(link.path, '/map')
    assert.deepEqual(Object.keys(link.query).sort(), ['compare', 'lat', 'lng', 'pins', 'retailPreview', 'zoom'])
    assert.equal(link.query.retailPreview, '1')
    assert.equal(link.query.compare, '1')
    assert.deepEqual(readPoints(link.query.pins, 1, 5), pins.map(p => [p.lng, p.lat]))
    assert.doesNotMatch(JSON.stringify(link), /imot|visit|Център/)
  }
})

test('pin writes respect the account, sync between tabs and preserve data on browser errors', t => {
  const scope = effectScope()
  const records = new Map()
  const events = new EventTarget()
  const storage = {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
  }
  Object.assign(globalThis, { localStorage: storage, window: events })
  t.after(() => {
    scope.stop()
    userProfile.value = null
    delete globalThis.window
    delete globalThis.localStorage
  })
  const { sites, siteSaveFailed, changeSite } = scope.run(useShopSites)
  changeSite(pin.id, pin)
  assert(siteSaveFailed.value)
  assert.equal(records.size, 0)
  userProfile.value = { id: 'account-a' }
  changeSite(pin.id, pin)
  assert.deepEqual(sites.value, [pin])
  userProfile.value = { id: 'account-b' }
  assert.deepEqual(sites.value, [])
  userProfile.value = { id: 'account-a' }
  assert.deepEqual(sites.value, [pin])
  const key = Array.from(records.keys())[0]
  records.set(key, '[]')
  events.dispatchEvent(Object.assign(new Event('storage'), { key }))
  assert.deepEqual(sites.value, [])
  changeSite(pin.id, pin)
  changeSite(pin.id, { ...pin, evidence: 'contact' })
  assert.equal(sites.value.length, 1)
  assert.equal(sites.value[0].evidence, 'contact')
  changeSite(pin.id)
  assert.deepEqual(sites.value, [])
  records.set(key, 'corrupt')
  changeSite(pin.id, pin)
  assert(siteSaveFailed.value)
  assert.equal(records.get(key), 'corrupt')
  records.set(key, JSON.stringify([pin]))
  storage.setItem = () => { throw Error('quota') }
  changeSite(pin.id)
  assert(siteSaveFailed.value)
  assert.deepEqual(sites.value, [pin])
})

test('pagination cannot append listings after a benchmark revision', () => {
  const comparison = { sample: 14, median: 18, p25: 15, p75: 22, city_sample: 100,
    city_median: 14, portal_count: 2, delta_pct: 10, median_monthly_eur: 1800, monthly_delta_eur: 180 }
  const page = { version: 'v1', comparison }
  assert(sameComparison(page, { ...page, comparison: { ...comparison } }))
  for (const key of Object.keys(comparison))
    assert(!sameComparison(page, { ...page, comparison: { ...comparison, [key]: comparison[key] + 1 } }), key)
})

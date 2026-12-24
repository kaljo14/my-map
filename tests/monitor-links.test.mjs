import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseQuery, stringifyQuery } from 'vue-router'
register('./source-loader.mjs', import.meta.url)
const { readMonitor, monitorQuery, readPoints, marketDestination } = await import('../src/api/monitorLink.ts')
const { matches, watchFilters, marketFilters } = await import('../src/api/monitor.ts')
const now = Date.parse('2026-12-01T10:00:00Z')

test('switching markets opens regional inventory from other sections and leaves city filters behind', () => {
  const dates = { period: 'custom', start: '2026-11-02', end: '2026-11-15' }
  for (const section of ['overview', 'inventory', 'analytics', 'activity', 'watchlist', 'map']) {
    const target = marketDestination('houses', section, dates)
    assert.deepEqual(target, {
      path: section === 'overview' ? '/monitor' : '/monitor/inventory',
      query: { market: 'sale', houses: 'all' },
    })
    assert.deepEqual(marketDestination('rent', section, dates).query, dates)
    assert.deepEqual(marketDestination('sale', section, dates).query, { market: 'sale', ...dates })
  }
})

test('old settlement links survive listings navigation and cannot open an unrelated city ad', () => {
  for (const section of ['overview', 'inventory']) {
    const state = readMonitor({
      houses: 'Своге', type: 'Office', offer: 'imot:7', max: '200', show: 'changes', watched: '1',
    }, now, section)
    assert.equal(state.market, 'houses')
    assert.equal(state.selected, '')
    assert.equal(state.inventory, true)
    assert.deepEqual(Object.fromEntries(marketFilters(state.filters)), {})
    assert.deepEqual(monitorQuery(state, 'inventory'), { market: 'sale', houses: 'Своге' })
    assert.deepEqual(monitorQuery(state, 'map'), { market: 'sale' })
  }
  assert.equal(readMonitor({ houses: ['all', 'Своге'] }, now).market, 'rent')
  assert.equal(readMonitor({ market: 'sale', houses: 'all' }, now, 'analytics').market, 'sale')
  assert.equal(readMonitor({ type: 'Shop' }, now).market, 'rent')
})

test('analytics links preserve explicit periods including 24 hours', () => {
  for (const period of ['1', '7', '30', '90', '180', '365', 'all', 'today']) {
    const state = readMonitor({ period }, now)
    assert.deepEqual(monitorQuery(state, 'analytics'), { period })
  }
})

test('bounds and VAT follow analytics through listings and saved searches', () => {
  const query = { min_price:'300', max_area:'40', min_rate:'9', vat:'excluded' }
  const state = readMonitor(query, now)
  assert.deepEqual(monitorQuery(state, 'inventory'), query)
  assert.deepEqual(Object.fromEntries(marketFilters(state.filters)), query)
  const listing = { price_eur:360, area_sqm:40, price_per_sqm:9, vat:'excluded' }
  assert.equal(matches(listing, state.filters), true)
  for (const change of [{vat:'included'}, {price_eur:299}, {area_sqm:41}, {price_per_sqm:8.99}]) {
    assert.equal(matches({...listing, ...change}, state.filters), false)
  }
  const params = new URLSearchParams()
  watchFilters(params, [], [state])
  const [search] = JSON.parse(params.get('searches'))
  assert.equal(search.min_price, 300)
  assert.equal(search.max_area, 40)
  assert.equal(search.min_rate, 9)
  assert.equal(search.vat, 'excluded')
})

test('a shared map restores the offer, price event, filters, drawn area and pin group', () => {
  const params = {
    market: 'sale',
    period: 'custom',
    start: '2026-10-25',
    end: '2026-11-02',
    source: 'address',
    type: 'Houses',
    query: 'Етаж 2 & 3 + двор',
    district: 'Център',
    min: '40',
    max: '250000',
    rate: '3100',
    location: 'mapped',
    polygon: '[[23,42],[23.5,42.7],[24,42]]',
    show: 'changes',
    kind: 'cut',
    percent: '5',
    offer: 'address:321',
    event: 'price:xyz',
    lat: '42.69',
    lng: '23.32',
    zoom: '14.75',
    pick: '23.32,42.69,address:321,imot:23',
    watched: '1',
    unread: '1',
  }
  const state = readMonitor(parseQuery(stringifyQuery(params)), now)
  assert.deepEqual(state.camera, { center: [23.32, 42.69], zoom: 14.75 })
  assert.deepEqual([...state.picked.ids], ['address:321', 'imot:23'])
  assert.deepEqual(monitorQuery(state, 'map'), params)
  assert.deepEqual(readMonitor(parseQuery(stringifyQuery(monitorQuery(state, 'map'))), now), state)
})

test('links omit personal data, defaults and unrelated section controls', () => {
  const state = readMonitor({ mode: 'list', notes: 'private', stars: 'private', kind: 'new', show: 'changes' }, now)
  state.filters.notes = 'private'
  assert.deepEqual(monitorQuery(state, 'overview'), {})
  assert.deepEqual(monitorQuery(state, 'activity'), { kind: 'new' })
  assert.deepEqual(monitorQuery(state, 'map'), { mode: 'list', show: 'changes', kind: 'new' })
})

test('invalid or repeated parameters cannot select a different item or break the market query', () => {
  const state = readMonitor(
    {
      offer: 'unknown:123',
      event: 'hidden',
      period: 'xyz',
      source: ['imot', 'address'],
      max: 'NaN',
      polygon: '{',
      mode: 'unknown',
      pick: '2,5,bad',
      kind: 'constructor',
      lat: '91',
      lng: '3',
      zoom: '12',
    },
    now,
  )
  assert.deepEqual(state, readMonitor({}, now))
  assert.deepEqual(readPoints('[[1,2],[3,4],[5,91]]'), [])
  assert.deepEqual(readPoints(JSON.stringify(Array(201).fill([1, 2]))), [])
})

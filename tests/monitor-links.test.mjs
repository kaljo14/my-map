import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseQuery, stringifyQuery } from 'vue-router'
register('./source-loader.mjs', import.meta.url)
const { readMonitor, monitorQuery, readPoints, marketDestination } = await import('../src/api/monitorLink.ts')
const { matches, watchFilters, marketFilters } = await import('../src/api/monitor.ts')
const now = Date.parse('2026-12-01T10:00:00Z')

test('the monitor opens on sales and keeps the selected market in shared links', () => {
  for (const section of ['overview', 'inventory', 'analytics', 'activity', 'watchlist']) {
    const state = readMonitor({}, now, section)
    assert.equal(state.market, 'sale')
    assert.equal(monitorQuery(state, section).market, 'sale')
    const rental = marketDestination('rent', section, state)
    assert.equal(readMonitor(rental.query, now, section).market, 'rent')
  }
})

test('older links with an unqualified rental listing ID stay in rentals', () => {
  const legacy = { offer: 'address:31' }
  const state = readMonitor(legacy, now, 'inventory')
  assert.equal(state.market, 'rent')
  assert.deepEqual(monitorQuery(state, 'inventory'), { ...legacy, market: 'rent' })
  assert.equal(readMonitor({ ...legacy, market: 'sale' }, now, 'inventory').market, 'sale')
})

test('switching to houses preserves the monitoring section and dates, falling back to inventory from the city map', () => {
  const dates = { period: 'custom', start: '2026-11-02', end: '2026-11-15' }
  for (const section of ['overview', 'inventory', 'analytics', 'activity', 'watchlist', 'map']) {
    const target = marketDestination('houses', section, dates)
    assert.deepEqual(target, {
      path: section === 'overview' ? '/monitor' : '/monitor/' + (section === 'map' ? 'inventory' : section),
      query: { market: 'sale', houses: 'all', ...dates },
    })
    assert.deepEqual(marketDestination('rent', section, dates).query, { market: 'rent', ...dates })
    assert.deepEqual(marketDestination('sale', section, dates).query, { market: 'sale', ...dates })
  }
})

test('switching markets keeps a price cut threshold without carrying over the listing or private filters', () => {
  const state = readMonitor({ market: 'sale', district: 'Лозенец', period: '7', kind: 'cut', percent: '10',
    offer: 'imot:4', watched: '1', unread: '1', show: 'changes' }, now, 'activity')
  const query = { market: 'sale', houses: 'all', period: '7', kind: 'cut', percent: '10' }
  assert.deepEqual(marketDestination('houses', 'activity', state).query, query)
  assert.deepEqual(marketDestination('houses', 'inventory', state).query, { ...query, show: 'changes' })
  assert.deepEqual(marketDestination('houses', 'overview', state).query, { market: 'sale', houses: 'all', period: '7' })
  assert.deepEqual(marketDestination('rent', 'activity', readMonitor(query, now, 'activity')).query,
    { market: 'rent', period: '7', kind: 'cut', percent: '10' })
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
  assert.equal(readMonitor({ houses: ['all', 'Своге'] }, now).market, 'sale')
  assert.equal(readMonitor({ market: 'sale', houses: 'all' }, now, 'map').market, 'sale')
  assert.equal(readMonitor({ type: 'Shop' }, now).market, 'sale')
})

test('house cut links retain the settlement, dates, change filters and selected event through reloads', () => {
  const scope = { market: 'sale', houses: 'Своге', period: 'custom', start: '2026-10-25', end: '2026-11-02',
    source: 'address', min: '80', max: '220000' }
  const filters = { kind: 'cut', percent: '5.5', watched: '1', unread: '1' }
  for (const section of ['overview', 'inventory', 'activity', 'watchlist', 'analytics']) {
    const query = { ...scope, offer: 'address:7', event: '388' }
    if (section === 'inventory') query.show = 'changes'
    if (section === 'activity' || section === 'inventory') Object.assign(query, filters)
    const state = readMonitor(parseQuery(stringifyQuery(query)), now, section)
    assert.equal(state.market, 'houses')
    assert.equal(state.houseArea, 'Своге')
    assert.deepEqual(monitorQuery(state, section), query)
    assert.deepEqual(monitorQuery({ ...state, selected: '' }, 'overview'), scope)
  }
  const old = readMonitor({ ...scope, type: 'Office', offer: 'imot:7', event: '388' }, now, 'inventory')
  assert.deepEqual(monitorQuery(old, 'inventory'), { market: 'sale', houses: 'Своге' })
})

test('analytics links preserve explicit periods including 24 hours', () => {
  for (const period of ['1', '7', '30', '90', '180', '365', 'all', 'today']) {
    const state = readMonitor({ period }, now)
    assert.deepEqual(monitorQuery(state, 'analytics'), { market: 'sale', period })
  }
})

test('bounds and VAT follow analytics through listings and saved searches', () => {
  const query = { min_price:'300', max_area:'40', min_rate:'9', vat:'excluded' }
  const state = readMonitor(query, now)
  assert.deepEqual(monitorQuery(state, 'inventory'), { market: 'sale', ...query })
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

test('Listings defaults to the list, while Map still defaults to split view', () => {
  for (const [section, mode] of [['inventory', 'list'], ['map', 'split']]) {
    const state = readMonitor({ mode: 'unknown' }, now, section)
    assert.equal(state.mode, mode)
    assert.deepEqual(monitorQuery(state, section), { market: 'sale' })
  }
})

test('city Listings links preserve the layout and map selection only while displaying a map', () => {
  const filters = { market: 'sale', district: 'Лозенец', type: 'Shop' }
  const camera = { lat: '42.67', lng: '23.32', zoom: '15' }
  for (const mode of ['split', 'map']) {
    const query = { ...filters, ...camera, mode, pick: '23.32,42.67,imot:7' }
    const state = readMonitor(parseQuery(stringifyQuery(query)), now, 'inventory')
    assert.equal(state.mode, 'split')
    assert.deepEqual(monitorQuery(state, 'inventory'), { ...query, mode: 'split' })
    assert.deepEqual(monitorQuery({ ...state, mode: 'list' }, 'inventory'), filters)
    assert.deepEqual(marketDestination('rent', 'inventory', state).query, { market: 'rent', mode: 'split' })
  }
})

test('house split links restore the settlement and camera without city map selections', () => {
  const camera = { lat: '42.96', lng: '23.35', zoom: '10.5' }
  for (const houses of ['all', 'Своге']) {
    const scope = { market: 'sale', houses, source: 'imot', max: '170000' }
    const query = { ...scope, mode: 'split', ...camera }
    const state = readMonitor(parseQuery(stringifyQuery({
      ...query, pick: '23.32,42.67,imot:7', neighborhood: 'Лозенец',
    })), now, 'inventory')
    assert.equal(state.market, 'houses')
    assert.equal(state.houseArea, houses)
    assert.equal(state.mode, 'split')
    assert.deepEqual(state.camera, { center: [23.35, 42.96], zoom: 10.5 })
    assert.equal(state.picked, undefined)
    assert.equal(state.neighborhood, '')
    assert.deepEqual(monitorQuery(state, 'inventory'), query)
    assert.deepEqual(monitorQuery({ ...state, mode: 'list' }, 'inventory'), scope)
    const city = readMonitor({
      neighborhood: 'Лозенец', pick: '23.32,42.67,imot:7', polygon: '[[23,42],[23.5,42.7],[24,42]]',
    }, now, 'inventory')
    assert.deepEqual(monitorQuery({
      ...state, picked: city.picked, neighborhood: city.neighborhood,
      filters: { ...state.filters, polygon: city.filters.polygon },
    }, 'inventory'), query)
  }
})

test('switching between city and regional listings keeps split mode without carrying over the location', () => {
  for (const market of ['rent', 'sale']) {
    const city = { mode: 'split', market }
    const state = readMonitor({
      ...city, district: 'Лозенец', polygon: '[[23,42],[23.5,42.7],[24,42]]',
      pick: '23.32,42.67,imot:7', lat: '42.67', lng: '23.32', zoom: '15',
    }, now, 'inventory')
    const target = marketDestination('houses', 'inventory', state)
    assert.deepEqual(target, {
      path: '/monitor/inventory',
      query: { market: 'sale', houses: 'all', mode: 'split' },
    })
    const regional = readMonitor({
      ...target.query, houses: 'Своге', lat: '42.96', lng: '23.35', zoom: '10.5',
    }, now, 'inventory')
    assert.deepEqual(marketDestination(market, 'inventory', regional).query, city)
  }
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
  assert.deepEqual(monitorQuery(state, 'overview'), { market: 'sale' })
  assert.deepEqual(monitorQuery(state, 'activity'), { market: 'sale', kind: 'new' })
  assert.deepEqual(monitorQuery(state, 'map'), { market: 'sale', mode: 'list', show: 'changes', kind: 'new' })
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

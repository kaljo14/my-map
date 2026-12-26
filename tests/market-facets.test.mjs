import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'
import { deferMarketRequests } from './market-requests.mjs'
import { setImmediate as flush } from 'node:timers/promises'
import { effectScope, nextTick, ref, shallowRef } from 'vue'

register('./source-loader.mjs', import.meta.url)
const { default: http } = await import('../src/api/httpClient.ts')
const { defaults } = await import('../src/api/monitor.ts')
const { useMarketFacets } =
  await import('../src/components/monitor/useMarketFacets.ts')

function setup(t, name = 'rent') {
  const scope = effectScope()
  t.after(() => scope.stop())
  const market = ref(name)
  const filters = ref(defaults())
  const data = shallowRef()
  const cards = shallowRef([])
  const calls = deferMarketRequests(t, http)
  const facets = scope.run(() => useMarketFacets(market, filters, data, cards))
  return { ...facets, filters, data, cards, calls, scope }
}

test('city options combine facets, cards, analytics and the selected district without duplicates', async (t) => {
  const f = setup(t)
  f.cards.value = [
    { property_type: 'Магазин', neighborhood: 'B' },
    { property_type: 'Offices' },
  ]
  f.data.value = {
    areas: [{ neighborhood: 'C' }],
    by_type: [{ category: 'Studio' }, { category: 'Shop' }],
    districts: [{ name: 'D' }],
    trends: [{ districts: [{ district: 'E' }, { district: 'B' }] }],
  }
  f.filters.value.district = 'F'
  assert.deepEqual(f.districts.value, ['B', 'C', 'D', 'E', 'F'])
  const pending = f.loadFacets()
  await f.loadFacets()
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0].path, '/api/rental-offers')
  assert.deepEqual(f.calls[0].query, { view: 'facets' })
  f.calls[0].respond({
    types: ['Къща', 'Офис'],
    areas: [{ neighborhood: 'A' }, { neighborhood: 'B' }],
  })
  await pending
  assert.deepEqual(f.types.value, ['Houses', 'Office', 'Shop', 'Studio'])
  assert.deepEqual(f.districts.value, ['A', 'B', 'C', 'D', 'E', 'F'])
  await f.loadFacets()
  assert.equal(f.calls.length, 1)
  f.resetFacets()
  assert.deepEqual(f.types.value, ['Office', 'Shop', 'Studio'])
  assert.deepEqual(f.districts.value, ['B', 'C', 'D', 'E', 'F'])
})

test('the unfiltered house map shares the menu request, including failures and retries', async (t) => {
  const f = setup(t, 'houses')
  f.filters.value.district = 'City'
  f.filters.value.type = 'Shop'
  f.requestedAreas.value = true
  const first = f.loadFacets()
  await nextTick()
  f.data.value = { version: 'v1' }
  await nextTick()
  assert.equal(f.calls.length, 1)
  f.calls[0].reject(Error('Offline'))
  await first
  assert.equal(f.settlementsFailed.value, true)
  assert.equal(f.areasFailed.value, true)
  const retry = f.loadFacets()
  assert.equal(f.calls.length, 2)
  assert.equal(f.calls[1].path, '/api/sale-offers')
  assert.deepEqual(f.calls[1].query, {
    view: 'facets',
    region: 'oblast',
    type: 'Houses',
  })
  const areas = [{ neighborhood: 'Своге', count: 7 }]
  f.calls[1].respond({ areas })
  await retry
  assert.equal(f.settlementsFailed.value, false)
  assert.deepEqual(f.settlements.value, areas)
  assert.deepEqual(f.districts.value, ['City'])
  assert.deepEqual(f.overviewAreas.value, areas)
  assert.equal(f.areasFailed.value, false)
  f.requestedAreas.value = false
  await nextTick()
  assert.equal(f.overviewAreas.value, undefined)
  f.requestedAreas.value = true
  await nextTick()
  assert.equal(f.calls.length, 2)
  assert.deepEqual(f.overviewAreas.value, areas)
  f.data.value = { version: 'v2' }
  await nextTick()
  assert.equal(f.overviewAreas.value, undefined)
  assert.equal(f.calls.length, 3)
  f.calls[2].respond({ areas: [] })
  await flush()
  assert.deepEqual(f.overviewAreas.value, [])
  assert.deepEqual(f.settlements.value, [])
})

test('filtered house counts use all matching settlements without replacing the menu', async (t) => {
  const f = setup(t, 'houses')
  const menu = [
    { neighborhood: 'Своге', count: 7 },
    { neighborhood: 'Самоков', count: 3 },
  ]
  const first = f.loadFacets()
  f.filters.value.source = 'imot'
  f.filters.value.max = '80000'
  f.filters.value.district = 'Своге'
  f.filters.value.polygon = [
    [23, 42],
    [24, 42],
    [24, 43],
  ]
  f.requestedAreas.value = true
  await nextTick()
  f.calls[0].respond({ areas: menu })
  await first
  f.data.value = { version: 'v1' }
  await nextTick()
  assert.equal(f.calls.length, 2)
  assert.equal(f.calls[1].path, '/api/sale-offers')
  assert.deepEqual(f.calls[1].query, {
    view: 'facets',
    region: 'oblast',
    type: 'Houses',
    source: 'imot',
    max: '80000',
  })
  f.filters.value.max = '65000'
  await nextTick()
  assert(f.calls[1].signal.aborted)
  assert.equal(f.calls[2].query.max, '65000')
  f.calls[2].reject(Error('Offline'))
  await flush()
  assert.equal(f.areasFailed.value, true)
  assert.equal(f.settlementsFailed.value, false)
  f.retryAreas()
  await nextTick()
  assert.equal(f.areasFailed.value, false)
  const filtered = [{ neighborhood: 'Самоков', count: 1 }]
  f.calls[3].respond({ areas: filtered })
  f.calls[1].respond({ areas: menu })
  await flush()
  assert.deepEqual(f.overviewAreas.value, filtered)
  assert.deepEqual(f.settlements.value, menu)
  f.filters.value = defaults()
  await nextTick()
  assert.deepEqual(f.overviewAreas.value, menu)
  assert.equal(f.calls.length, 4)
})

test('a new publication or closing the map cancels stale filtered house counts', async (t) => {
  const f = setup(t, 'houses')
  f.filters.value.location = 'none'
  f.data.value = { version: 'v1' }
  f.requestedAreas.value = true
  await nextTick()
  assert.equal(f.calls.length, 1)
  f.data.value = { version: 'v2' }
  await nextTick()
  assert(f.calls[0].signal.aborted)
  assert.equal(f.calls[1].query.location, 'none')
  f.requestedAreas.value = false
  await nextTick()
  assert(f.calls[1].signal.aborted)
  f.calls[0].reject(Error('Superseded'))
  f.calls[1].respond({ areas: [{ neighborhood: 'Своге', count: 1 }] })
  await flush()
  assert.equal(f.overviewAreas.value, undefined)
  assert.equal(f.areasFailed.value, false)
})

test('reset and disposal invalidate outstanding options and counts even when the response arrives late', async (t) => {
  const f = setup(t, 'sale')
  const stale = f.loadFacets()
  f.requestedAreas.value = true
  await nextTick()
  f.resetFacets()
  assert(f.calls[0].signal.aborted)
  assert(f.calls[1].signal.aborted)
  const current = f.loadFacets()
  f.calls[2].respond({ types: ['Shop'] })
  await current
  f.calls[0].respond({ types: ['Houses'] })
  f.calls[1].respond({ areas: [{ neighborhood: 'Old' }] })
  await stale
  await flush()
  assert.deepEqual(f.types.value, ['Shop'])
  assert.equal(f.overviewAreas.value, undefined)
  assert.equal(f.areasFailed.value, false)

  f.resetFacets()
  const pending = f.loadFacets()
  f.scope.stop()
  assert(f.calls[3].signal.aborted)
  f.calls[3].respond({ types: ['Houses'] })
  await pending
  assert.deepEqual(f.types.value, [])
})

test('open neighborhood counts reload on filters and publications and stop when closed', async (t) => {
  const f = setup(t, 'sale')
  f.filters.value.type = 'Office'
  f.requestedAreas.value = true
  await nextTick()
  assert.equal(f.calls[0].path, '/api/sale-offers')
  assert.deepEqual(f.calls[0].query, { view: 'areas', type: 'Office' })
  f.filters.value.max = '80000'
  await nextTick()
  assert(f.calls[0].signal.aborted)
  assert.equal(f.calls[1].query.max, '80000')
  const areas = [{ neighborhood: 'Center', count: 2 }]
  f.calls[1].respond({ areas })
  f.calls[0].reject(Error('Superseded'))
  await flush()
  assert.deepEqual(f.overviewAreas.value, areas)
  assert.equal(f.areasFailed.value, false)
  f.data.value = { version: 'v2' }
  await nextTick()
  f.calls[2].reject(Error('Offline'))
  await flush()
  assert.equal(f.areasFailed.value, true)
  f.requestedAreas.value = false
  await nextTick()
  assert.equal(f.areasFailed.value, false)
  assert.equal(f.calls.length, 3)
})

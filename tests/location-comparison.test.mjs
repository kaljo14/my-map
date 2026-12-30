import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)

const { useLocationComparison, compareCategory } = await import('../src/composables/useLocationComparison.ts')
const { readPoints } = await import('../src/api/monitorLink.ts')
const { usePlacesManager } = await import('../src/composables/usePlacesManager.ts')
const { default: api } = await import('../src/api/places.ts')

const center = { lat: 42.7, lng: 23.3 }
const north = meters => ({ ...center, lat: center.lat + meters * 180 / (Math.PI * 6371000) })
const place = (id, meters, extra = {}) => ({
  ...north(meters), name: id, place_id: id, business_status: 'OPERATIONAL', ...extra,
})

test('comparison uses full place records and preserves source dates, regardless of polygon, tags or layer visibility', async t => {
  const grocery = 'grocery store'
  const scraped_at = '2026-03-10T12:15:00Z'
  const request = t.mock.method(api, 'getPlaces', async () => [
    place('chain', 499, { tags: 'lidl', scraped_at }),
    place('untagged', 10, { scraped_at: '2025-11-18T12:00:00Z' }),
    place('outside', 501),
    place('closed', 120, { business_status: 'CLOSED_PERMANENTLY', scraped_at: '2026-04-15T12:00:00Z' }),
    place('unknown', 150, { business_status: undefined }),
    place('bad coordinate', 300, { lat: null }),
  ])
  const map = usePlacesManager([{ category: grocery }], true)
  await map.fetchAll()
  const layer = map.instances[0]
  assert.equal(layer.visible, false)
  assert.equal(layer.filteredPlaces.length, 3, 'all operating businesses with a valid pin are visible by default')
  map.toggleGroceryTagFilter('lidl')
  assert.equal(layer.filteredPlaces.length, 1)
  map.activePolygon.value = [[42, 23], [42.1, 23], [42, 23.1]]
  assert.equal(layer.filteredPlaces.length, 0)
  const result = compareCategory(layer, [center, north(950), north(2200)])
  assert.equal(result.status, 'ready')
  assert.equal(result.latest, Date.parse(scraped_at))
  assert.deepEqual(result.nearby.map(list => list.map(m => m.place.name)),
    [['untagged', 'chain'], ['outside', 'chain'], []])
  assert.equal(result.nearby[0][1].place.scraped_at, scraped_at)
  assert(Math.abs(result.nearby[0][0].metres - 10) < 0.1)
  assert.equal(request.mock.callCount(), 1)
})

test('missing data, loading and failures stay distinct from a measured zero', () => {
  const layer = { places: [place('elsewhere', 1000)] }
  assert.equal(compareCategory({ ...layer, isLoading: true }, [center]).status, 'Loading…')
  assert.equal(compareCategory({ ...layer, error: 'failed' }, [center]).status, 'Failed')
  assert.equal(compareCategory({ places: [] }, [center]).status, 'No data')
  assert.equal(compareCategory({ places: [place('no location', 3, { lng: 0 })] }, [center]).status, 'No data')
  const result = compareCategory(layer, [center])
  assert.equal(result.nearby[0].length, 0)
  assert(!Number.isFinite(result.latest))
})

test('restored pins, numbering and removal keep the map and comparison aligned', () => {
  const comparison = useLocationComparison()
  const sites = [center, north(15), north(230), north(600), north(700)]
  const query = JSON.stringify(sites.map(p => [p.lng, p.lat]))
  const add = site => comparison.addPin(site.lat, site.lng)
  comparison.clearPins()
  add(center)
  comparison.openComparison()
  assert(!comparison.isComparisonOpen.value)
  comparison.clearPins()
  for (const [lng, lat] of readPoints(query, 1, 5)) comparison.addPin(lat, lng)
  comparison.openComparison()
  assert(comparison.isComparisonOpen.value)
  const { pins } = comparison
  assert.deepEqual(pins.value.map(({ lat, lng }) => ({ lat, lng })), sites)
  comparison.removePin(pins.value[1].id)
  add(north(22))
  assert.deepEqual(pins.value.map(p => p.index), [1, 2, 3, 4, 5])
  assert.equal(new Set(pins.value.map(p => p.id)).size, 5)
  while (pins.value.length > 1) comparison.removePin(pins.value[0].id)
  assert(!comparison.isComparisonOpen.value)
  comparison.clearPins()
})

test('both feature pages describe the 500 m comparison, visible polygon layers and current reference sources', async () => {
  const { useFeaturesTranslations } = await import('../src/composables/useFeaturesTranslations.ts')
  const { lang } = await import('../src/language.ts')
  const { t } = useFeaturesTranslations()
  for (const locale of ['bg', 'en']) {
    lang.value = locale
    const section = icon => t.value.sections.find(s => s.icon === icon)
    assert.match(section('compare_arrows').description, /500/)
    assert.match(section('draw').description, /слоеве|layers/)
    assert.equal(section('transfer_within_a_station'), undefined)
    assert.match(section('group').description, /2021/)
    assert.match(JSON.stringify(section('group')), /OpenStreetMap/)
    assert.match(JSON.stringify(section('storefront')), /Minimart/)
    assert.match(JSON.stringify(section('real_estate_agent')), /€\/[мm]²\//)
    assert.match(JSON.stringify(section('directions_transit')), /[МM]1–[МM]4/)
  }
})

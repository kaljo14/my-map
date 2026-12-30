import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { featureFilter } from '@maplibre/maplibre-gl-style-spec'
register('./source-loader.mjs', import.meta.url)
const { combinedRating, chainFor, matchesBusiness, parseGroceryTags, needsReview, webLink, sourceTypes, sportGroup } =
  await import('../src/composables/businessEvidence.ts')
const { usePlacesManager } = await import('../src/composables/usePlacesManager.ts')
const { default: api } = await import('../src/api/places.ts')
const { portalOverdue } = await import('../src/components/monitor/offerEvidence.ts')

const grocery = 'grocery store'
const place = { name: 'Local shop', category: grocery, lat: 42.7, lng: 23.3, business_status: 'OPERATIONAL' }

test('grocery links use named brands only and include untagged Minimart records', async t => {
  assert.deepEqual(parseGroceryTags('bad,constructor,LIDL,lidl,fantastico'), ['lidl','fantastiko'])
  assert.deepEqual(parseGroceryTags('big-chains,lidl'), ['big-chains'])
  assert.equal(chainFor('Minimart Gotse Delchev'), 'minimart')
  assert.equal(chainFor('Minimartino'), undefined)
  assert.equal(chainFor('НАШ МАГАЗИН', ['big-chains', 'delivery']), undefined)
  assert.equal(chainFor('ФАНТАСТИКО'), 'fantastiko')
  assert.equal(matchesBusiness({ ...place, tags:['unknown'] }, grocery, ['big-chains']), false)
  assert.equal(matchesBusiness({ ...place, business_status:'CLOSED_TEMPORARILY' }, grocery, []), false)
  assert.equal(matchesBusiness({ ...place, lat:0 }, grocery, []), false)
  t.mock.method(api, 'getPlaces', async () => [
    place, { ...place, name:'MiniMart' }, { ...place, name:'Store', tags:'lidl,big-chains' },
    { ...place, name:'Lidl', business_status:'CLOSED_PERMANENTLY' },
  ])
  const map = usePlacesManager([{ category:grocery }], true)
  await map.fetchAll()
  const names = () => map.instances[0].filteredPlaces.map(row => row.name)
  assert.deepEqual(names(), ['Local shop','MiniMart','Store'])
  map.toggleGroceryTagFilter('big-chains')
  assert.deepEqual(names(), ['MiniMart','Store'])
  map.toggleGroceryTagFilter('minimart')
  assert.deepEqual(names(), ['MiniMart'])
  map.toggleGroceryTagFilter('all')
  assert.equal(names().length, 3)
})

test('ordinary maps cannot load or turn on commercial categories', async t => {
  const get = t.mock.method(api, 'getPlaces', async () => [place])
  const map = usePlacesManager(undefined, false)
  await map.fetchAll()
  map.toggleGroceryTagFilter('lidl')
  for (const layer of map.instances) {
    map.toggleVisible(layer.config.category)
    await layer.fetchPlaces()
    assert.equal(layer.visible, false)
    assert.equal(layer.isLoading, false)
    assert.deepEqual(layer.selectedTagFilters, [])
  }
  assert.equal(get.mock.callCount(), 0)
})

test('public POIs keep community amenities and omit businesses in mixed OSM categories', async () => {
  const { visiblePoiCategory, communityPoiFilter } = await import('../src/composables/poiSnapshot.ts')
  const { filter } = featureFilter(communityPoiFilter, 'layers[0].filter')
  const shown = properties => filter({ zoom: 14 }, { type: 1, properties })
  for (const category of ['food', 'retail', 'finance']) {
    assert.equal(visiblePoiCategory(category, false), false)
    assert.equal(visiblePoiCategory(category, true), true)
  }
  assert.equal(visiblePoiCategory('constructor', true), false)
  for (const properties of [
    { category: 'food', amenity: 'cafe' }, { category: 'retail', shop: 'convenience' },
    { category: 'other', amenity: 'car_wash' }, { category: 'leisure', leisure: 'fitness_centre' },
    { category: 'culture', tourism: 'hotel' }, { category: 'education', amenity: 'library', shop: 'books' },
  ]) assert.equal(shown(properties), false)
  for (const properties of [
    { category: 'other', amenity: 'bench' }, { category: 'health', amenity: 'hospital' },
    { category: 'education', amenity: 'school' }, { category: 'culture', tourism: 'museum' },
    { category: 'leisure', leisure: 'playground' },
  ]) {
    assert.equal(visiblePoiCategory(properties.category, false), true)
    assert.equal(shown(properties), true)
  }
})

test('source categories support both comma-separated strings and JSON arrays', () => {
  assert.deepEqual(sourceTypes('["gym","health",null]'), ['gym','health'])
  assert.deepEqual(sourceTypes('convenience_store, food'), ['convenience_store','food'])
  assert.deepEqual(sourceTypes('[malformed'), [])
  assert.equal(sportGroup({ types:'["establishment","gym"]' }), 'fitness')
  assert.equal(sportGroup({ types:'establishment,health' }), 'other')
  assert.equal(matchesBusiness({ ...place, types:'["gym"]' }, 'gym', ['other']), false)
})

test('sparse ratings, missing timestamps and invalid links are handled explicitly', () => {
  assert.equal(combinedRating([{ avgRating:5, ratedCount:1 }, { avgRating:3, ratedCount:9 }]), 3.2)
  assert.equal(combinedRating([]), 0)
  assert.equal(needsReview(undefined, 30), true)
  assert.equal(needsReview('2026-04-03', 30, Date.parse('2026-12-24')), true)
  assert.equal(needsReview('2026-12-19', 180, Date.parse('2026-12-24')), false)
  assert.equal(webLink('javascript:alert(1)'), undefined)
  assert.equal(webLink('https://user@example.com/'), undefined)
  assert.equal(webLink('https://example.com/'), 'https://example.com/')
})

test('overdue portal checks respect Sofia weekends, DST changes and each UTC sales schedule', () => {
  const overdue = (seen, now, sale = false, source = 'address', oblast = false) =>
    portalOverdue(seen, sale, Date.parse(now), source, oblast)
  const friday = '2026-03-27T13:00:02Z'
  assert.equal(overdue(friday, '2026-03-30T06:59:59Z'), false)
  assert.equal(overdue(friday, '2026-03-30T07:00:00Z'), true)
  assert.equal(overdue('2026-10-23T12:00:00Z', '2026-10-26T07:45:00Z'), false)
  assert.equal(overdue('2026-10-23T12:00:00Z', '2026-10-26T08:00:00Z'), true)
  assert.equal(overdue('2026-12-21T07:00:30Z', '2026-12-21T10:59:59Z'), false)
  assert.equal(overdue('2026-12-21T07:00:30Z', '2026-12-21T11:00:00Z'), true)
  assert.equal(overdue('2026-12-21T09:20:00Z', '2026-12-21T13:19:00Z', true), false)
  assert.equal(overdue('2026-12-21T09:20:00Z', '2026-12-21T13:20:00Z', true), true)
  assert.equal(overdue('2026-12-21T08:20:00Z', '2026-12-21T12:20:00Z', true, 'imot'), true)
  assert.equal(overdue('2026-12-21T02:05:00Z', '2026-12-21T09:04:59Z', true, 'home2u', true), false)
  assert.equal(overdue('2026-12-21T01:05:00Z', '2026-12-21T08:05:00Z', true, 'imot', true), true)
})

test('barbershop changes reload the category and clean up session pins', async t => {
  const { useShopManagement } = await import('../src/composables/useShopManagement.ts')
  const saved = { ...place, name: 'Barber', place_id: 'new', category: 'barbershop' }
  t.mock.method(api, 'createPlace', async data => {
    assert.equal(data.category, 'barbershop')
    return saved
  })
  t.mock.method(api, 'deletePlace', async id => assert.equal(id, saved.place_id))
  const refresh = t.mock.fn(async () => {})
  const shops = useShopManagement(refresh)
  shops.toggleAddShopMode()
  shops.onMapClick({ lat: place.lat, lng: place.lng })
  shops.newShopName.value = saved.name
  await shops.saveShop()
  assert.equal(shops.userAddedShops.value[0].place_id, 'new')
  assert.equal(refresh.mock.callCount(), 1)
  shops.confirmDelete(saved)
  await shops.deleteBarbershop()
  assert.equal(refresh.mock.callCount(), 2)
  assert.equal(shops.userAddedShops.value.length, 0)
})

test('POI links use only the dated Sofia source and preserve actual node identifiers', async t => {
  const { poiSource, poiMinZoom, poiCoverage, poiDetails, poiCategory } = await import('../src/composables/poiSnapshot.ts')
  const { lang } = await import('../src/language.ts')
  const original = lang.value
  t.after(() => { lang.value = original; delete globalThis.window })
  globalThis.window = { location: { origin: 'https://map.example' } }
  const { default: tiles } = await import('../src/api/tiles.ts')
  assert.equal(poiSource, 'sofia_pois_20261219')
  assert.equal(tiles.getOsmPoisTileUrlTemplate(), 'https://map.example/api/martin/sofia_pois_20261219/{z}/{x}/{y}')
  assert.equal(poiMinZoom, 12)
  lang.value = 'en'
  assert.match(poiCoverage(), /19 Dec 2026.*nodes only.*partial/)
  const minimart = poiDetails({ osm_id: 6906532393, name: 'Minimart', shop: 'convenience', category: 'retail' }, 23.3, 42.7)
  assert.equal(minimart.name, 'Minimart')
  assert.deepEqual(minimart.tags, ['convenience'])
  assert.equal(minimart.url, 'https://www.openstreetmap.org/node/6906532393')
  assert.equal(poiCategory(minimart.category), 'Shops & services')
  assert.equal(poiCategory('constructor'), 'Other')
  assert.match(poiDetails({ osm_id: '../way/5' }, 23.3, 42.7).url, /^https:\/\/www.openstreetmap.org\/\?mlat=/)
  lang.value = 'bg'
  assert.match(poiCoverage(), /19\.12\.2026.*частично/)
  const groceries = ['supermarket','deli','convenience','greengrocer','grocery']
  for (const shop of groceries) {
    const node = poiDetails({ osm_id: '12981824144', shop, category: 'retail' }, 23.3, 42.7)
    assert.match(node.name, /[а-я]/i)
    assert.equal(node.url, 'https://www.openstreetmap.org/node/12981824144')
  }
})

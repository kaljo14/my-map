import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'

register('./source-loader.mjs', import.meta.url)
// Exercise the same opt-in that the browser reads before loading the map.
globalThis.window = {
  location: { search: '?retailPreview=1' },
  sessionStorage: { setItem() {} },
}
const { businessSelector } = await import('../src/businessSelector.ts')
delete globalThis.window

const { commercialKind, commercialLabel, commercialSearches } =
  await import('../src/composables/commercialListings.ts')
const { useAdresLocationsLayer } =
  await import('../src/composables/useAdresLocationsLayer.ts')
const { default: http } = await import('../src/api/httpClient.ts')
const { lang } = await import('../src/language.ts')

const shop = {
  source: 'address',
  offer_id: 1,
  property_type: 'Магазин',
  lat: 42.7,
  lng: 23.3,
}
const office = { ...shop, offer_id: 2, property_type: 'Offices' }
function page(view, fields = {}) {
  return new Response(
    JSON.stringify({ version: 'test', offers: [], ...fields }),
    { headers: { 'X-Market-View': view } },
  )
}
function setup(t, respond) {
  const calls = []
  function submit(path, q, signal) {
    calls.push({ path, q, signal })
    return respond(q, path, signal)
  }
  t.mock.method(http, 'get', async (path, signal) => {
    const url = new URL(path, 'http://localhost')
    return submit(url.pathname, Object.fromEntries(url.searchParams), signal)
  })
  t.mock.method(http, 'post', async (path, data, signal) =>
    submit(path, data, signal),
  )
  const map = {
    on() {},
    off() {},
    isStyleLoaded: () => true,
    addLayer() {},
    getLayer() {},
    getSource() {
      return this.source
    },
    addSource(_, src) {
      this.source = {
        ...src,
        setData(data) {
          this.data = data
        },
      }
    },
    getZoom: () => 11,
    getBounds: () => ({
      getWest: () => 23.1,
      getEast: () => 23.65,
      getSouth: () => 42.5,
      getNorth: () => 42.9,
    }),
  }
  return { calls, map, layer: useAdresLocationsLayer() }
}

test('business mode uses exact commercial categories with bilingual labels', () => {
  assert.equal(businessSelector, true)
  const rules = JSON.parse(commercialSearches)
  assert.ok(rules.length <= 50)
  const names = new Set(rules.map((r) => r.type))
  assert.equal(names.size, rules.length)
  for (const kind of [
    'Shop',
    'Office',
    'Заведение',
    'Склад',
    'Commercial building',
    'Търговско помещение',
    'Bar & Restaurant',
    'Workshop / warehouse',
  ])
    assert.ok(names.has(kind))
  for (const kind of [
    '',
    'Houses',
    'Apartment',
    'Studio',
    'Land',
    '1-bedroom apartment',
    'Гараж',
    'Unknown',
    '__proto__',
  ]) {
    assert.equal(commercialKind(kind), '')
    assert.ok(!names.has(kind))
  }
  assert.equal(commercialKind('Магазин'), 'Shop')
  assert.equal(commercialKind('Офис'), 'Office')
  lang.value = 'en'
  assert.equal(commercialLabel(''), 'All commercial properties')
  assert.equal(commercialLabel('Склад'), 'Warehouse')
  lang.value = 'bg'
  assert.equal(commercialLabel('Shop'), 'Магазин')
  assert.equal(commercialLabel(''), 'Всички бизнес имоти')
})

test('all commercial rules apply to counts, clusters, every list and its cursor', async (t) => {
  const { calls, map, layer } = setup(t, (q) =>
    page(
      q.view,
      q.view === 'viewport'
        ? {
            active: 12,
            unplaced: 10,
            clusters: [{ lat: 42.7, lng: 23.3, count: 2 }],
          }
        : {
            offers: [q.after_offer ? office : shop],
            next_offer: { after_source: 'address', after_offer: '1' },
          },
    ),
  )
  await layer.toggleAdresLocations(map)
  assert.equal(layer.sale.value, false)
  assert.equal(layer.browsing.value, true)
  assert.equal(layer.tab.value, 'inventory')
  assert.equal(layer.inventoryCount.value, 12)
  assert.equal(layer.unplacedCount.value, 10)
  assert.equal(map.source.data.features[0].properties.count, 2)
  assert.equal(calls[0].q.cluster, '1')
  for (const view of ['inventory', 'archive', 'activity', 'no-pin'])
    await layer.loadExtra(view)
  await layer.loadExtra('inventory', true)
  assert.deepEqual(
    layer.extra.value.inventory.offers.map((o) => o.offer_id),
    [1, 2],
  )
  assert.equal(calls.at(-1).q.after_offer, '1')
  assert.deepEqual(
    calls.map((c) => c.q.view),
    ['viewport', 'inventory', 'archive', 'activity', 'no-pin', 'inventory'],
  )
  for (const { path, q } of calls) {
    assert.equal(path, '/api/rental-offers')
    assert.equal(q.searches, commercialSearches)
    assert.equal(q.type, undefined)
    assert.equal(q.region, undefined)
  }
})

test('restore applies type and limits before the first viewport, clear stays scoped and switches retain the district', async (t) => {
  const { calls, map, layer } = setup(t, (q, path) =>
    q.view === 'facets'
      ? page(q.view, {
          types: path.includes('sale')
            ? ['Office', 'Land', 'Соларен парк']
            : ['Shop', 'Магазин', 'Apartment', 'Автомивка'],
        })
      : page(q.view, { offers: [shop] }),
  )
  const district = 'Лозенец'
  await layer.toggleAdresLocations(map, false, true, {
    kind: 'Магазин',
    district,
    maxRent: 1800,
    minArea: 50,
    maxArea: 125,
    settlement: 'test',
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].q.type, 'Shop')
  assert.equal(calls[0].q.searches, undefined)
  assert.equal(calls[0].q.max, '1800')
  assert.equal(calls[0].q.min, '50')
  assert.equal(calls[0].q.max_area, '125')
  assert.equal(layer.filters.settlement, '')
  assert.deepEqual(layer.kinds.value, ['Shop', 'Office', 'Заведение', 'Склад'])
  await layer.loadKinds()
  assert.deepEqual(layer.kinds.value, ['Shop', 'Автомивка'])
  await layer.loadExtra('inventory')
  assert.equal(calls.at(-1).q.max_area, '125')
  await layer.toggleAdresLocations(map, true, true)
  assert.equal(calls.at(-1).path, '/api/sale-offers')
  assert.equal(calls.at(-1).q.district, district)
  assert.equal(calls.at(-1).q.searches, commercialSearches)
  assert.equal(calls.at(-1).q.max, undefined)
  await layer.loadKinds()
  assert.deepEqual(layer.kinds.value, ['Office', 'Соларен парк'])
  await layer.setRegion(true)
  await layer.loadSettlements()
  assert.equal(layer.oblast.value, false)
  assert.ok(calls.every(({ q }) => !q.region && !q.settlement))
  await layer.toggleAdresLocations(map, false, false, { kind: 'Houses' })
  assert.equal(calls.at(-1).q.searches, commercialSearches)
  assert.equal(layer.filters.kind, '')
  Object.assign(layer.filters, { kind: '', district: '', maxArea: '' })
  await layer.refresh(map)
  assert.equal(calls.at(-1).q.searches, commercialSearches)
  assert.equal(calls.at(-1).q.district, undefined)
  await layer.toggleAdresLocations(map)
})

test('a replaced or invalid response cannot leave unrelated pins or rows in the selector', async (t) => {
  let resolve
  const { calls, map, layer } = setup(t, (q) => {
    if (q.type === 'Office')
      return new Promise((done) => {
        resolve = done
      })
    if (q.type === 'Склад')
      return page(q.view, { offers: [{ ...shop, property_type: 'Apartment' }] })
    return page(q.view, { offers: [shop] })
  })
  await layer.toggleAdresLocations(map)
  await layer.loadExtra('inventory')
  assert.equal(map.source.data.features.length, 1)
  layer.filters.kind = 'Office'
  const pending = layer.refresh(map)
  await nextTick()
  assert.equal(layer.extra.value.inventory, undefined)
  assert.equal(map.source.data.features.length, 0)
  const signal = calls.at(-1).signal
  layer.filters.kind = 'Склад'
  assert.equal(signal.aborted, true)
  resolve(page('viewport', { offers: [office] }))
  await pending
  await layer.refresh(map)
  assert.equal(layer.failed.value, true)
  assert.equal(layer.hasSnapshot.value, false)
  assert.equal(layer.listings.value.length, 0)
  await layer.loadExtra('inventory')
  assert.equal(layer.extraFailed.value, 'inventory')
  assert.equal(layer.extra.value.inventory, undefined)
  await layer.toggleAdresLocations(map)
})

test('business map links restore a city search before the first request and keep visible filters', async (t) => {
  const { effectScope, reactive, shallowRef } = await import('vue')
  const route = reactive({
    name: 'map',
    query: {
      retailPreview: '1',
      region: 'oblast',
      settlement: 'test',
      district: 'Лозенец',
      type: 'Office',
      max_area: '120',
    },
  })
  const router = {
    replace({ query }) {
      route.query = query
    },
  }
  t.mock.module('vue-router', {
    namedExports: { useRoute: () => route, useRouter: () => router },
  })
  const { useMapLink } = await import('../src/composables/useMapLink.ts')
  const scope = effectScope()
  try {
    const { calls, map, layer } = scope.run(() =>
      setup(t, (q) => page(q.view, { offers: [office] })),
    )
    map.getCenter = () => ({ lng: 23.3, lat: 42.7 })
    const hidden = new Proxy({}, { get: () => false })
    const store = new Proxy(
      {
        mapInstance: map,
        adresLocations: reactive(layer),
        intelligence: { enabled: new Set(), options: {}, focused: 0 },
        reference: { entries: [], enabled: {}, types: [] },
        osmPois: { showOsmPois: false, setCategory() {} },
      },
      { get: (state, key) => state[key] ?? hidden },
    )
    const open = shallowRef(false)
    const link = scope.run(() =>
      useMapLink(store, open, [], () => {}, shallowRef(true), shallowRef({})),
    )
    await link.restoreMapLink(map, Promise.resolve())
    await nextTick()
    assert.equal(open.value, true)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].path, '/api/rental-offers')
    assert.equal(calls[0].q.type, 'Office')
    assert.equal(calls[0].q.max_area, '120')
    assert.equal(calls[0].q.district, 'Лозенец')
    assert.equal(calls[0].q.region, undefined)
    assert.equal(calls[0].q.settlement, undefined)
    assert.equal(route.query.retailPreview, '1')
    assert.equal(route.query.market, 'rent')
    assert.equal(route.query.type, 'Office')
    assert.equal(String(route.query.max_area), '120')
    assert.equal(route.query.region, undefined)
    assert.equal(layer.tab.value, 'inventory')
    assert.equal(route.query.tab, undefined)
    layer.tab.value = 'map'
    await nextTick()
    assert.equal(route.query.tab, 'map')
  } finally {
    scope.stop()
  }
})

test('location cards open commercial inventory only for an unambiguous advertised district', async () => {
  const { matchedDistrict, useCommercialSearch } =
    await import('../src/composables/useCommercialSearch.ts')
  const districts = ['Център', 'Лозенец']
  assert.equal(matchedDistrict(['ЦЕНТЪР', 'ЦЕНТЪР'], districts), 'Център')
  assert.equal(matchedDistrict(['ЦЕНТЪР', 'ЖК. ЛОЗЕНЕЦ'], districts), undefined)
  assert.equal(matchedDistrict(['ЦЕНТЪР'], ['Център', 'Centre']), undefined)
  assert.equal(matchedDistrict(['Unknown'], districts), undefined)
  let labels = ['ЦЕНТЪР']
  const instance = {
    value: {
      getLayer: (id) => id === 'listing-district',
      project: (p) => p,
      queryRenderedFeatures: () =>
        labels.map((label) => ({ properties: { label } })),
      getContainer: () => ({ querySelectorAll: () => [] }),
    },
  }
  const links = useCommercialSearch(instance, () => districts)
  const center = links.at([23.321, 42.696])
  assert.match(center.label, /Център/)
  center.open()
  assert.equal(links.request.value.district, 'Център')
  labels = []
  links.at([23, 42]).open()
  assert.equal(links.request.value.district, undefined)
  instance.value = null
  center.open()
  assert.equal(links.request.value.district, undefined)
})

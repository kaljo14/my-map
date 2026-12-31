import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { effectScope, nextTick, reactive, ref, shallowRef } from 'vue'

register('./source-loader.mjs', import.meta.url)
globalThis.window = { location: { pathname: '/business', search: '' } }
const { businessSelector } = await import('../src/businessSelector.ts')
delete globalThis.window

const {
  commercialKind,
  commercialLabel,
  commercialSearches,
  commercialTypesParam,
  isCommercialComparison,
} = await import('../src/composables/commercialListings.ts')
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
const apartment = { ...shop, property_type: 'Тристаен апартамент' }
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
    getSource(name) {
      return name === 'adres-locations' ? this.source : this.labels
    },
    addSource(name, src) {
      this[name === 'adres-locations' ? 'source' : 'labels'] = {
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

function delayStyle(map) {
  const events = new Map()
  let ready = false
  map.isStyleLoaded = () => ready
  map.on = (event, f) => {
    if (typeof f !== 'function') return
    if (!events.has(event)) events.set(event, new Set())
    events.get(event).add(f)
  }
  map.off = (event, f) => events.get(event)?.delete(f)
  return {
    emit(event, loaded = ready) {
      ready = loaded
      for (const f of [...(events.get(event) ?? [])]) f()
    },
    subscribed: event => events.get(event)?.size ?? 0,
  }
}

test('slow map style renders the latest commercial points once without another request', async t => {
  let response = shop
  const { calls, map, layer } = setup(t, q => page(q.view, { offers: [response] }))
  const style = delayStyle(map)
  const visible = new Set()
  map.getLayer = () => true
  map.setLayoutProperty = (id, _, value) => {
    if (value === 'visible') visible.add(id)
    else visible.delete(id)
  }
  await layer.toggleAdresLocations(map)
  assert.equal(map.source, undefined)
  style.emit('idle', false)
  assert.equal(map.source, undefined)
  response = office
  await layer.refresh(map, true)
  style.emit('idle', true)
  assert.equal(map.source?.data.features.length, 1)
  assert.equal(map.source.data.features[0].properties.offer_id, office.offer_id)
  assert.equal(visible.size, 3)
  assert.equal(style.subscribed('idle'), 0)
  style.emit('idle')
  assert.equal(calls.length, 2)
  await layer.toggleAdresLocations(map)
})

test('a loaded style can display only eligible offers while unrelated tiles are still pending', async t => {
  for (const before of [true, false]) {
    const { calls, map, layer } = setup(t, q => page(q.view, {
      offers: [shop, { ...shop, offer_id: 9981, lng: null, lat: null, hiddenPin: 'outside' }],
    }))
    const style = delayStyle(map)
    let active = before
    map.getStyle = () => active ? { layers: [] } : undefined
    await layer.toggleAdresLocations(map, true)
    if (!before) {
      assert.equal(map.source, undefined)
      active = true
      style.emit('style.load', false)
    }
    assert.equal(map.isStyleLoaded(), false)
    assert.equal(map.source?.data.features.length, 1)
    assert.equal(map.source.data.features[0].properties.offer_id, shop.offer_id)
    assert.deepEqual(map.labels.data.features, [])
    assert.equal(style.subscribed('idle'), 0)
    assert.equal(calls.length, 1)
    await layer.refresh(null)
  }
})

test('a replaced group leaves no stale property or cluster count on the label source', async t => {
  let offers = [shop, { ...shop, offer_id: 3 }]
  const { calls, map, layer } = setup(t, q => page(q.view, { offers }))
  await layer.toggleAdresLocations(map, true)
  const [label] = map.labels.data.features
  assert.deepEqual(label.geometry, map.source.data.features[0].geometry)
  assert.deepEqual(label.properties, { count: 2, aggregate: false })
  offers = [office]
  await layer.refresh(map, true)
  assert.deepEqual(map.labels.data.features, [])
  assert.equal(map.source.data.features[0].properties.offer_id, office.offer_id)
  offers = []
  await layer.refresh(map, true)
  assert.deepEqual(map.labels.data.features, [])
  assert.deepEqual(map.source.data.features, [])
  assert.equal(calls.length, 3)
  await layer.refresh(null)
})

test('style replacements keep a single click target and release all delegated events on disposal', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const { map, layer } = scope.run(() => setup(t, q => page(q.view, {offers: [shop]})))
  const handlers = new Map()
  map.on = (event, target, fn) => {
    if (typeof fn !== 'function') return
    const key = event + ':' + target
    if (!handlers.has(key)) handlers.set(key, [])
    handlers.get(key).push(fn)
  }
  map.off = (event, target, fn) => {
    const list = handlers.get(event + ':' + target)
    if (list?.includes(fn)) list.splice(list.indexOf(fn), 1)
  }
  await layer.toggleAdresLocations(map)
  for (let reload = 0; reload < 2; reload++) {
    map.source = undefined
    map.labels = undefined
    await layer.refresh(map)
    assert.equal(map.source.data.features.length, 1)
  }
  const counts = () => ['click','mouseenter','mouseleave'].map(e => handlers.get(e + ':adres-locations-circle')?.length)
  assert.deepEqual(counts(), [1,1,1])
  await layer.refresh(null)
  assert.deepEqual(counts(), [0,0,0])
  await layer.refresh(map)
  assert.deepEqual(counts(), [1,1,1])
  scope.stop()
  assert.deepEqual(counts(), [0,0,0])
})

test('a late style event cannot revive a closed or detached commercial layer', async t => {
  const { map, layer } = setup(t, q => page(q.view, { offers: [shop] }))
  const style = delayStyle(map)
  await layer.toggleAdresLocations(map)
  await layer.toggleAdresLocations(map)
  style.emit('idle', true)
  assert.equal(style.subscribed('idle'), 0)
  assert.equal(map.source, undefined)
  style.emit('idle', false)
  await layer.toggleAdresLocations(map)
  await layer.refresh(null)
  style.emit('load', true)
  style.emit('idle', true)
  assert.equal(style.subscribed('idle'), 0)
  assert.equal(style.subscribed('load'), 0)
  assert.equal(map.source, undefined)
})

test('business mode uses exact commercial categories with bilingual labels', () => {
  assert.equal(businessSelector, true)
  const rules = JSON.parse(commercialSearches)
  assert.ok(rules.length <= 50)
  const names = new Set(rules.map((r) => r.type))
  assert.equal(names.size, rules.length)
  assert.deepEqual(JSON.parse(commercialTypesParam), [...names])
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

test('a stale card cannot open a residential building, history or price change', async (t) => {
  const { saleReviewDetail } = await import('../src/api/saleChoice.ts')
  let detail = apartment
  const event = {
    ...shop,
    kind: 'price_changed',
    before: { property_type: 'House' },
    after: { property_type: 'Shop' },
  }
  const { map, layer, calls } = setup(t, (q) =>
    q.view === 'detail'
      ? page(q.view, {
          offers: [
            {
              ...detail,
              lifecycle: 'active',
              history: [{ price_eur: 600 }],
              resolution: { version: 'v', fingerprint: 'f' },
            },
          ],
        })
      : page(q.view, { offers: [shop], events: [event] }),
  )
  await layer.toggleAdresLocations(map, true)
  layer.inspect(apartment)
  layer.pickOffer(apartment)
  assert.equal(layer.currentOffer.value, undefined)
  assert.equal(layer.picked.value, undefined)
  await layer.loadHistory({ source: shop.source, offer_id: shop.offer_id })
  assert.equal(calls.length, 1)
  await layer.loadExtra('activity')
  assert.deepEqual(layer.changes.value, [])
  const inspect = () => saleReviewDetail(shop, new AbortController().signal)
  assert.equal(await inspect(), undefined)
  await layer.loadHistory(shop)
  assert.equal(layer.offerHistories.value.size, 0)
  detail = { ...shop, property_type: 'Shop' }
  layer.inspect(await inspect())
  assert.equal(layer.currentOffer.value.property_type, 'Shop')
  await layer.loadHistory(shop)
  assert.equal(layer.offerHistories.value.get('address:1')[0].price_eur, 600)
})

test('legacy ad IDs, old saved results and incorrect detail responses cannot reveal homes', async (t) => {
  const { useOfferSelection } =
    await import('../src/components/monitor/useOfferSelection.ts')
  const scope = effectScope()
  t.after(() => scope.stop())
  let detail = apartment
  const event = {
    ...shop,
    id: 'old',
    kind: 'price_changed',
    before: { property_type: 'Къща' },
  }
  const { calls } = setup(t, (q) =>
    page(q.view, { offers: [detail], events: [event] }),
  )
  const byKey = shallowRef(new Map([['address:1', apartment]]))
  const market = ref('rent')
  const s = scope.run(() =>
    useOfferSelection({
      byKey,
      market,
      data: shallowRef({ events: [event] }),
      shopFinder: ref(false),
      routeOffer: () => 'address:1',
    }),
  )
  s.openBriefListing(apartment)
  s.openEvent(event)
  assert.equal(s.selected.value, '')
  s.selected.value = 'address:1'
  assert.equal(s.current.value, undefined)
  await flush()
  assert.equal(s.current.value, undefined)
  assert.equal(s.selectedEvent.value, undefined)
  assert.deepEqual(s.selectedEvents.value, [])
  byKey.value = new Map([['address:1', shop]])
  s.selected.value = 'address:1'
  await flush()
  assert.equal(s.current.value, undefined)
  detail = office
  s.selected.value = 'address:1'
  await flush()
  assert.equal(s.current.value, undefined)
  detail = shop
  s.selected.value = 'address:1'
  s.eventId.value = event.id
  await flush()
  assert.deepEqual(s.current.value, shop)
  assert.deepEqual(s.selectedEvents.value, [])
  assert.equal(s.selectedEvent.value, undefined)
  market.value = 'houses'
  await flush()
  assert.equal(s.current.value, undefined)
  assert.equal(calls.length, 4)
  assert.ok(calls.every(({ path }) => path === '/api/rental-offers'))
})

test('commercial comparisons verify the subject, benchmark category and every peer', () => {
  const comparison = { category: 'Shop' }
  const valid = {
    offers: [shop, { ...shop, property_type: 'Shop' }],
    comparison,
  }
  assert.equal(isCommercialComparison(shop, valid), true)
  assert.equal(isCommercialComparison(apartment, valid), false)
  assert.equal(
    isCommercialComparison(shop, {
      ...valid,
      comparison: { category: 'Houses' },
    }),
    false,
  )
  for (const peer of [apartment, office, { ...shop, property_type: null }])
    assert.equal(
      isCommercialComparison(shop, { comparison, offers: [shop, peer] }),
      false,
    )
})

test('business asking prices stay scoped on initialization, restore and district links', async () => {
  const { askingPrices, priceKinds, readAskingPrices, offerHref } =
    await import('../src/composables/askingPrices.ts')
  assert.deepEqual(priceKinds, ['Shop', 'Office'])
  assert.equal(askingPrices.kind, 'Shop')
  for (const kind of ['', 'Houses', 'Studio', 'Office']) {
    readAskingPrices('rent', kind, 'unknown', 'count')
    assert.equal(askingPrices.kind, kind === 'Office' ? 'Office' : 'Shop')
    const url = new URL(
      offerHref('Лозенец', 'address:1'),
      'https://example.test',
    )
    assert.equal(url.pathname, '/business/listings')
    assert.equal(url.searchParams.get('type'), askingPrices.kind)
    assert.equal(url.searchParams.get('offer'), 'address:1')
  }
  askingPrices.kind = 'Apartment'
  assert.equal(askingPrices.kind, 'Shop')
})

test('business map links restore a city search before the first request and keep visible filters', async (t) => {
  const route = reactive({
    name: 'business',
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
    assert.equal(route.query.retailPreview, undefined)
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

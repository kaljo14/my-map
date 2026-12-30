import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import { test } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { createServer } from 'vite'
import { createRenderer, ssrContextKey } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

// Run the actual route setup, watchers and lifecycle without a browser or tiles.
const renderer = createRenderer({
  createComment: () => ({}),
  insert() {},
  remove() {},
  parentNode: () => null,
  nextSibling: () => null,
})

function cityPage({ district }) {
  const offers = district
    ? [{ source: 'imot', offer_id: 1, neighborhood: district }]
    : []
  return { offers }
}

async function monitorFixture(t, pageFor = cityPage) {
  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false,
    plugins: [vue()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) },
    },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const original = {
    localStorage: globalThis.localStorage,
    document: globalThis.document,
    window: globalThis.window,
  }
  t.after(() => Object.assign(globalThis, original))
  globalThis.localStorage = { getItem: () => null, setItem() {} }
  globalThis.document = Object.assign(new EventTarget(), {
    documentElement: {},
    querySelector: () => null,
    getElementById: () => null,
  })
  const { default: Monitor } = await vite.ssrLoadModule(
    '/src/views/MonitorView.vue',
  )
  const { default: http } = await vite.ssrLoadModule('/src/api/httpClient.ts')
  globalThis.window = Object.assign(new EventTarget(), {
    location: new URL('http://localhost'),
    scrollTo() {},
    setInterval,
    clearInterval,
  })
  const calls = []
  async function respond(path, params) {
    calls.push({ path, ...params })
    return Response.json(
      { version: 'v1', ...pageFor(params) },
      { headers: { 'X-Market-View': params.view } },
    )
  }
  t.mock.method(http, 'get', (path) => {
    const url = new URL(path, 'http://localhost')
    return respond(url.pathname, Object.fromEntries(url.searchParams))
  })
  t.mock.method(http, 'post', respond)
  const { monitorRoutes } = await vite.ssrLoadModule('/src/router/monitor.ts')
  const routes = [
    ...monitorRoutes,
    { path: '/retail/shops', name: 'shop-finder', component: Monitor },
  ]

  async function mount(path) {
    calls.length = 0
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push(path)
    const app = renderer
      .createApp({ ...Monitor, render: () => null })
      .use(router)
    app.provide(ssrContextKey, {})
    const state = app.mount({}).$.setupState
    await flush()
    async function loadChanges() {
      await flush()
      t.mock.timers.tick(220)
      await flush()
      return calls.at(-1)
    }
    return { app, router, state, calls, loadChanges }
  }
  return mount
}

test('monitor routes request the correct market and release listeners on unmount', async (t) => {
  const mount = await monitorFixture(t)
  for (const [path, view, market] of [
    ['/monitor', 'summary', 'sale'],
    ['/monitor/activity?market=sale', 'activity', 'sale'],
    ['/monitor/analytics?market=sale&houses=all', 'analytics', 'sale'],
    ['/monitor/inventory?offer=imot:7', 'inventory', 'rental'],
    ['/monitor/watchlist', 'watchlist', 'sale'],
    ['/monitor/watchlist?market=rent', 'watchlist', 'rental'],
    ['/monitor/map', 'inventory', 'sale'],
    ['/retail/shops', 'inventory', 'rental'],
  ]) {
    const { app, calls } = await mount(path)
    try {
      const primary = calls.find((call) => call.view === view)
      assert.ok(primary, path)
      assert.equal(primary.path, '/api/' + market + '-offers', path)
      if (view === 'analytics') {
        assert.equal(primary.region, 'oblast')
        assert.equal(primary.part, 'overview')
      }
      if (path.includes('offer=')) {
        assert.ok(
          calls.some((call) => call.view === 'detail' && call.offer === '7'),
        )
      }
      if (path === '/retail/shops') assert.equal(primary.type, 'Shop')
    } finally {
      app.unmount()
    }
    assert.equal(getEventListeners(window, 'storage').length, 0)
    assert.equal(getEventListeners(document, 'visibilitychange').length, 0)
  }
})

test('Listings switches between a filtered list and the neighborhood map in place', async (t) => {
  const mount = await monitorFixture(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { app, router, state, loadChanges } = await mount(
    '/monitor/inventory?source=imot',
  )
  try {
    assert.equal(state.mode, 'list')
    state.mode = 'split'
    state.updateViewport([23.2, 42.6, 23.4, 42.8])
    const totals = await loadChanges()
    assert.ok(state.split)
    assert.equal(router.currentRoute.value.path, '/monitor/inventory')
    assert.equal(router.currentRoute.value.query.mode, 'split')
    assert.equal(totals.path, '/api/sale-offers')
    assert.equal(totals.view, 'viewport')
    assert.equal(totals.cluster, 'neighborhood')
    assert.equal(totals.source, 'imot')

    state.chooseNeighborhood('Лозенец')
    const district = await loadChanges()
    assert.equal(district.view, 'inventory')
    assert.equal(district.district, 'Лозенец')
    assert.equal(district.bounds, undefined)
    assert.equal(district.source, 'imot')
    assert.equal(state.results[0]?.offer_id, 1, 'Include offers without pins')

    state.mode = 'list'
    await flush()
    assert.equal(state.split, false)
    assert.deepEqual(router.currentRoute.value.query, {
      market: 'sale',
      source: 'imot',
      district: 'Лозенец',
    })

    state.chooseMarket('rent')
    const rental = await loadChanges()
    assert.equal(router.currentRoute.value.query.market, 'rent')
    assert.equal(rental.path, '/api/rental-offers')
  } finally {
    app.unmount()
  }
})

test('house split keeps unpinned inventory and activity when panning and selecting a settlement', async (t) => {
  const house = { source: 'imot', property_type: 'Къща', lat: null, lng: null }
  const offers = [
    { ...house, offer_id: 1, neighborhood: 'Своге' },
    { ...house, offer_id: 2, neighborhood: 'Самоков' },
  ]
  const areas = offers.map(({ neighborhood }) => ({ neighborhood, count: 1 }))
  const mount = await monitorFixture(t, ({ view, settlement }) => {
    if (view === 'facets') return { areas }
    const rows = offers.filter(o => !settlement || o.neighborhood === settlement)
    if (view === 'activity') {
      return { offers: rows, events: [{ source: 'imot', offer_id: 1, kind: 'new', id: '7' }] }
    }
    return { offers: rows }
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { app, router, state, calls, loadChanges } = await mount(
    '/monitor/inventory?market=sale&houses=all&mode=split&lat=42.96&lng=23.35&zoom=10.5',
  )
  try {
    assert.ok(state.split)
    assert.deepEqual(state.mapView, { center: [23.35, 42.96], zoom: 10.5 })
    state.updateViewport([23.2, 42.6, 23.4, 42.8])
    await loadChanges()
    assert.equal(state.pageView, 'inventory')
    assert.equal(state.neighborhoodOverview, false)
    assert.deepEqual(state.overviewAreas, areas)
    assert.deepEqual(state.results.map(o => o.offer_id), [1, 2])

    state.pickMarker({ center: [23.55, 42.34], ids: new Set(['imot:2']) })
    assert.deepEqual(state.results.map(o => o.offer_id), [2, 1])
    state.resetMapSelection()
    state.locate(state.results[1])
    await flush()
    assert.equal(state.selected, 'imot:2')
    assert.equal(router.currentRoute.value.query.pick, undefined)
    assert.equal(state.results[1].lat, null)
    assert.equal(state.results[1].lng, null)

    state.houseArea = 'Своге'
    const selected = await loadChanges()
    assert.equal(state.selected, '')
    assert.equal(selected.view, 'inventory')
    assert.equal(selected.settlement, 'Своге')
    assert.equal(router.currentRoute.value.query.houses, 'Своге')
    assert.equal(router.currentRoute.value.query.mode, 'split')
    assert.deepEqual(state.results.map(o => o.offer_id), [1])

    state.inventory = false
    state.updateViewport([23.3, 42.7, 23.4, 42.8])
    const changes = await loadChanges()
    assert.equal(changes.view, 'activity')
    assert.equal(changes.settlement, 'Своге')
    assert.equal(state.overviewAreas, undefined)
    assert.equal(router.currentRoute.value.query.show, 'changes')
    assert.deepEqual(state.results.map(o => o.offer_id), [1])
    for (const call of calls) {
      assert.equal(call.path, '/api/sale-offers')
      assert.equal(call.region, 'oblast')
      assert.equal(call.type, 'Houses')
      assert.notEqual(call.view, 'viewport')
      assert.equal(call.bounds, undefined)
      assert.equal(call.district, undefined)
      assert.equal(call.polygon, undefined)
    }
  } finally {
    app.unmount()
  }
})

test('old map links open split Listings and retain the city search', async (t) => {
  const mount = await monitorFixture(t)
  const { app, router, state } = await mount(
    '/monitor/map?market=sale&houses=all&mode=map&source=address&lat=42.67&lng=23.32&zoom=13',
  )
  try {
    assert.equal(router.currentRoute.value.path, '/monitor/inventory')
    assert.equal(router.currentRoute.value.query.mode, 'split')
    assert.equal(state.market, 'sale')
    assert.equal(state.filters.source, 'address')
    assert.deepEqual(state.mapView, { center: [23.32, 42.67], zoom: 13 })
    assert.ok(state.split)
    assert.ok(!state.tabs.includes('map'))
    assert.deepEqual(state.layouts.map(item => item.value), ['list', 'split'])
    await router.push('/monitor/map?mode=list')
    assert.equal(router.currentRoute.value.fullPath, '/monitor/inventory')
    assert.equal(state.mode, 'list')
  } finally {
    app.unmount()
  }
})

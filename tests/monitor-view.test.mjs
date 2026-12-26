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

test('monitor routes request the correct market and release listeners on unmount', async (t) => {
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
      { version: 'v1' },
      { headers: { 'X-Market-View': params.view } },
    )
  }
  t.mock.method(http, 'get', (path) => {
    const url = new URL(path, 'http://localhost')
    return respond(url.pathname, Object.fromEntries(url.searchParams))
  })
  t.mock.method(http, 'post', respond)
  const routes = [
    { path: '/monitor/:section?', name: 'monitor', component: Monitor },
    { path: '/retail/shops', name: 'shop-finder', component: Monitor },
  ]

  for (const [path, view] of [
    ['/monitor', 'summary'],
    ['/monitor/activity?market=sale', 'activity'],
    ['/monitor/analytics?market=sale&houses=all', 'analytics'],
    ['/monitor/inventory?offer=imot:7', 'inventory'],
    ['/monitor/watchlist', 'watchlist'],
    ['/monitor/map', 'inventory'],
    ['/retail/shops', 'inventory'],
  ]) {
    calls.length = 0
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push(path)
    const app = renderer
      .createApp({ ...Monitor, render: () => null })
      .use(router)
    app.provide(ssrContextKey, {})
    try {
      app.mount({})
      await flush()
      const primary = calls.find((call) => call.view === view)
      assert.ok(primary, path)
      assert.equal(
        primary.path,
        path.includes('market=sale')
          ? '/api/sale-offers'
          : '/api/rental-offers',
      )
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

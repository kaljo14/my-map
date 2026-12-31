import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'
import { createMemoryHistory, createRouter } from 'vue-router'

register('./source-loader.mjs', import.meta.url)
const { monitorRoutes } = await import('../src/router/monitor.ts')
const { loadShopHistory } = await import('../src/api/shopHistory.ts')

test('existing history bookmarks resolve to the protected history page', () => {
  const router = createRouter({ history: createMemoryHistory(), routes: monitorRoutes })
  for (const url of ['/property-history', '/property-history/']) {
    assert.equal(router.resolve(url).name, 'shop-history')
    assert.equal(router.resolve(url).meta.requiresAuth, true)
  }
})

test('the history request uses the map session and never puts credentials in URLs or caches', async t => {
  const signal = new AbortController().signal
  globalThis.window = { Clerk: { session: { getToken: async () => 'test-only' } } }
  t.after(() => { delete globalThis.window })
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('<html></html>', {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Lonctus-View': 'shop-history-v1' },
  }))
  assert.equal(await loadShopHistory('bg', signal), '<html></html>')
  assert.deepEqual(fetch.mock.calls[0].arguments, ['/api/property-history/report?lang=bg', {
    signal, cache: 'no-store', credentials: 'omit', redirect: 'error',
    headers: { Accept: 'text/html', Authorization: 'Bearer test-only' },
  }])
})

test('expired sessions, redirects to the map shell and cancelled loads never render a report', async t => {
  const controller = new AbortController()
  globalThis.window = {}
  t.after(() => { delete globalThis.window })
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('denied', { status: 401 }))
  await assert.rejects(loadShopHistory('en', controller.signal), /Sign-in/)
  assert.equal(fetch.mock.callCount(), 0)
  window.Clerk = { session: { getToken: async () => 'test-only' } }
  await assert.rejects(loadShopHistory('en', controller.signal), /unavailable/)
  fetch.mock.mockImplementation(async () => new Response('shell', { headers: { 'Content-Type': 'text/html' } }))
  await assert.rejects(loadShopHistory('en', controller.signal), /unavailable/)
  controller.abort()
  await assert.rejects(loadShopHistory('en', controller.signal), { name: 'AbortError' })
  assert.equal(fetch.mock.callCount(), 2)
})

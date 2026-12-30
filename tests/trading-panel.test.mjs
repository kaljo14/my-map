import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate as flush } from 'node:timers/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { createServer } from 'vite'
import { createRenderer, ssrContextKey } from 'vue'

test('the trading panel keeps mixed sites in order and reuses a single public extract', async (t) => {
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
  const { default: Panel } = await vite.ssrLoadModule('/src/components/sites/TradingHours.vue')
  const { lang } = await vite.ssrLoadModule('/src/language.ts')
  const renderer = createRenderer({
    createComment: () => ({}),
    insert() {},
    remove() {},
    parentNode: () => null,
    nextSibling: () => null,
  })
  function mount(points) {
    const rows = points.map((point, i) => ({
      id: String(i),
      data: {
        name: 'Private ' + i,
        location: { point, evidence: 'candidate' },
      },
    }))
    const app = renderer.createApp(
      { ...Panel, render: () => null },
      { rows, profile: 'coffee', initialTime: '13:00' },
    )
    app.provide(ssrContextKey, {})
    const instance = app.mount({}).$
    const state = instance.setupState
    const render = () => {
      const blocks = []
      Panel.ssrRender(instance.proxy, (block) => blocks.push(block), instance, {}, instance.props, state)
      return blocks.join('')
    }
    t.after(() => app.unmount())
    return { state, render }
  }
  const get = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, '/intelligence/trading-hours-20261226.json')
    return new Response(readFileSync(new URL('../public' + url, import.meta.url)))
  })
  const { state: unplaced } = mount([undefined, undefined])
  assert.equal(unplaced.usable, 0)
  assert.equal(get.mock.callCount(), 0)
  const pin = { lng: 23.32135772705078, lat: 42.69779586791992 }
  const { state: panel, render } = mount([pin, undefined, pin])
  await flush()
  assert.equal(panel.time, '13:00')
  panel.date = '2027-01-13'
  assert.deepEqual(
    panel.columns.map((row) => row.groups?.direct.open),
    [29, undefined, 29],
  )
  panel.time = '07:45'
  assert.equal(panel.columns[0].groups.direct.open, 7)
  panel.reach = 'unique'
  assert.equal(panel.results.length, 0)
  panel.reach = 'shared'
  panel.category = 'cafe'
  panel.filter = 'unknown'
  assert.equal(panel.results.length, 6)
  const id = panel.results[0].place.id
  panel.changePlace(id, { target: { value: 'ignore' } })
  assert.equal(panel.results.length, 5)
  panel.changeCategory('cafe', { target: { value: 'both' } })
  assert.equal(panel.results.length, 5)
  panel.changePlace(id, { target: { value: '' } })
  assert.equal(panel.results.length, 6)
  panel.clearFilters()
  panel.radius = 150
  assert.equal(panel.columns[0].groups.direct.total, 2)
  lang.value = 'bg'
  assert.equal(panel.unit, 'м')
  assert.match(render(), /Обекти за проверка/)
  lang.value = 'en'
  assert.equal(panel.unit, 'm')
  const html = render()
  assert.match(html, /Mark the entrance to compare nearby places/)
  assert.match(html, /Thai-Чай/)
  assert.match(html, /openstreetmap.org\/node\/12546526444/)
  assert.ok(
    html.indexOf('Private 0') < html.indexOf('Private 1') && html.indexOf('Private 1') < html.indexOf('Private 2'),
  )
  assert.equal(get.mock.callCount(), 1)
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { createServer } from 'vite'
import { createRenderer, createSSRApp, reactive, ssrContextKey, watch } from 'vue'
import { renderToString } from 'vue/server-renderer'

test('storefront editor, access comparison and route preview share private evidence in both languages', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false,
    plugins: [vue()],
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const load = (name) => vite.ssrLoadModule('/src/components/sites/' + name + '.vue').then((m) => m.default)
  const [Editor, Comparison, Route] = await Promise.all([
    load('FieldEditor'),
    load('FieldComparison'),
    load('FieldRoute'),
  ])
  const { lang } = await vite.ssrLoadModule('/src/language.ts')
  const renderer = createRenderer({
    createComment: () => ({}),
    insert() {},
    remove() {},
    parentNode: () => null,
    nextSibling: () => null,
  })
  function mount(component, props) {
    const app = renderer.createApp({ ...component, render: () => null }, props)
    app.provide(ssrContextKey, {})
    const state = app.mount({}).$.setupState
    t.after(() => app.unmount())
    return state
  }
  const fetched = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.ok(
      [
        '/intelligence/field-routes.bin',
        '/intelligence/field-exits.json',
        '/intelligence/trading-hours-20261226.json',
      ].includes(url),
    )
    return new Response(readFileSync(new URL('../public' + url, import.meta.url)))
  })
  const data = reactive({
    name: 'Test',
    location: { point: { lat: 42.69505, lng: 23.32454 }, evidence: 'candidate', source: '', reviewer: '', date: '' },
    visits: [],
  })
  const edit = mount(Editor, { data })
  edit.addCount()
  assert.equal(data.field, undefined)
  assert.equal(fetched.mock.callCount(), 0)
  Object.assign(data.location, { evidence: 'visit', source: 'Private note', reviewer: 'AB', date: '2025-11-07' })
  edit.addCount()
  const c = data.field.counts[0]
  assert.ok(Number.isNaN(c.passers))
  edit.tick(c, 1)
  edit.tick(c, 1)
  edit.tick(c, -1)
  assert.equal(c.passers, 1)
  await edit.requestExits()
  const exit = edit.options[0].e
  edit.chooseExit({ target: { value: String(exit.id) } })
  edit.addRoute()
  assert.equal(data.field.approaches[0].fromLat, exit.lat)
  edit.setDate('opening', { target: { value: '2027-01-30' } })
  edit.addNotice()
  Object.assign(data.field.notices[0], {
    name: 'Roadworks',
    from: '2027-02-05',
    to: '2027-02-06',
    mode: 'delivery',
    source: 'javascript:alert(1)',
  })
  const rows = [{ id: 'one', data }]
  const panel = mount(Comparison, { rows })
  assert.equal(panel.sites[0].notices[0].link, undefined)
  assert.ok(panel.sites[0].notices[0].flags)
  panel.mode = 'walk'
  assert.equal(panel.sites[0].notices.length, 0)
  lang.value = 'en'
  const en = await renderToString(createSSRApp(Comparison, { rows }))
  assert.match(en, /Opening week/)
  assert.match(en, /Deliveries/)
  assert.doesNotMatch(en, /href="javascript:/)
  lang.value = 'bg'
  assert.match(await renderToString(createSSRApp(Editor, { data })), /Броене пред обекта/)
  const route = mount(Route, {
    approach: { ...data.field.approaches[0], fromLat: 42.6980936, fromLng: 23.3214994 },
    profile: 'coffee',
    time: '07:45',
  })
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Route did not load')), 5000)
    const stop = watch(
      () => [route.map, route.places, route.error, route.shopsError],
      ([map, places, error, shopsError]) => {
        if (!error && !shopsError && (!map || !places)) return
        stop()
        clearTimeout(timer)
        resolve()
      },
    )
  })
  assert.equal(route.map.crossings.length, 1)
  assert.ok(route.nearby.length)
  assert.equal(route.selection.time, '07:45')
  assert.equal(fetched.mock.callCount(), 3)
  data.location.evidence = 'candidate'
  assert.equal(panel.sites[0].routes.length, 0)
  assert.equal(panel.sites[0].counts.length, 0)
})

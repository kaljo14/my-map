import { register } from 'node:module'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, nextTick, reactive, shallowRef } from 'vue'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'

register('./source-loader.mjs', import.meta.url)
class Popup {
  setLngLat() { return this }
  setDOMContent() { return this }
  addTo() { return this }
  once(event, callback) { if (event === 'close') this.close = callback }
  remove() { this.close() }
}
mock.module('maplibre-gl', { namedExports: { Popup } })
const { useMetroPlans, parseMetroPeriod } = await import('../src/composables/useMetroPlans.ts')
const { projects, filterProjects, completion, evidence, position, geoJSON, plannedSites } =
  await import('../src/data/metro/projects.ts')
const { points, corridors } = await import('../src/data/metro/locations.ts')
const { lang } = await import('../src/language.ts')

test('each planned stop has evidence, unique identity and correct branch order', () => {
  const stops = projects.flatMap(p => p.stops)
  assert.equal(new Set(projects.map(p => p.id)).size, 6)
  assert.equal(stops.length, 19)
  assert.equal(new Set(stops.map(s => s.id)).size, 19)
  assert.equal(stops.filter(s => s.name).length, 9)
  assert.equal(stops.filter(s => s.hub === 'simeonovo').length, 2)
  assert.equal(corridors.obelya, undefined)
  assert.deepEqual(corridors.malinova[0], position(projects.find(p => p.id === 'studentski').stops[2]))
  for (const project of projects) {
    assert.ok(project.junction)
    const targets = project.milestones.filter(m => m.headline && !m.superseded)
    assert.ok(targets.length <= 1)
    assert.equal(completion(project), targets[0])
    if (targets.length) {
      const updated = { ...project, milestones: project.milestones.map(m => ({ ...m, superseded: !!m.headline })) }
      assert.equal(completion(updated), undefined)
    }
    assert.ok(evidence(project).length >= 2)
    for (const source of evidence(project)) {
      assert.equal(new URL(source.url).protocol, 'https:')
      assert.ok(source.published)
    }
    const route = corridors[project.id]
    let last = 0
    for (const stop of project.stops) {
      assert.ok(stop.location.bg && stop.location.en)
      assert.ok(position(stop))
      if (route) {
        const index = route.indexOf(position(stop))
        assert.ok(index > last, stop.id)
        last = index
      }
    }
  }
  for (const [lon, lat] of [...Object.values(points), ...Object.values(corridors).flat()]) {
    assert.ok(lon > 23.1 && lon < 23.5 && lat > 42.55 && lat < 42.8)
  }
})

test('filters count only published city targets, never an estimate, tender, start or horizon', () => {
  for (const [period, count] of [['2027', 1], ['2028', 7], ['undated', 12], ['all', 19]]) {
    assert.equal(filterProjects(period).flatMap(p => p.stops).length, count)
  }
  assert.equal(parseMetroPeriod('2030'), '2028')
  assert.equal(parseMetroPeriod(['all']), '2028')
  for (const alias of ['M3', 'М6', 'СК ЦСКА', 'trakiya']) {
    assert.deepEqual(filterProjects('2028', alias).map(p => p.id), ['slatina'])
  }
  assert.equal(completion(projects.find(p => p.id === 'slatina')).year, 2028)
  assert.equal(completion(projects.find(p => p.id === 'lyulin')), undefined)
  assert.equal(geoJSON(projects, 'bg').features.filter(f => f.geometry.type === 'Point').length, 18)
  const sites = plannedSites('en')
  assert.equal(sites.length, 18)
  assert.equal(sites.find(s => s.id === 'simeonovo').project, 'M2 · Malinova Dolina / M1 · Business Park')
  assert.equal(sites.find(s => s.id === 'yoanna').target, null)
  assert.equal(plannedSites('bg').find(s => s.id === 'cska').target, 'Начало на 2028')
})

class FakeMap {
  sources = new Map([['metro-stops', { data: 'operating stations' }]])
  layers = new Map()
  events = new Map()
  on(type, ...args) {
    assert.ok(!this.events.has(type))
    this.events.set(type, args.at(-1))
    return { unsubscribe: () => this.events.delete(type) }
  }
  getSource(id) { return this.sources.get(id) }
  addSource(id, source) { this.sources.set(id, { ...source, setData(data) { this.data = data } }) }
  removeSource(id) { this.sources.delete(id) }
  getLayer(id) { return this.layers.get(id) }
  addLayer(layer) { this.layers.set(layer.id, layer) }
  removeLayer(id) { this.layers.delete(id) }
}

test('map filters update only the plan source, survive style reloads and leave no duplicate handlers', async () => {
  const map = new FakeMap()
  const scope = effectScope()
  const prevWindow = globalThis.window
  globalThis.window = { matchMedia: () => ({ matches: false }) }
  const previous = globalThis.document
  globalThis.document = { createElement: () => ({}) }
  try {
    const state = scope.run(() => reactive(useMetroPlans(shallowRef(map))))
    assert.equal(state.catalogue, undefined)
    state.toggle()
    state.toggle()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(map.layers.size, 0)
    state.toggle()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(map.layers.size, 4)
    const source = map.getSource('metro-plans')
    assert.equal(source.data.features.length, 8)
    const style = {
      version: 8, sources: { 'metro-plans': { type: 'geojson', data: source.data } },
      glyphs: 'https://example.org/{fontstack}/{range}.pbf', layers: [...map.layers.values()],
    }
    assert.deepEqual(validateStyleMin(style).map(err => err.message), [])
    state.period = '2027'
    lang.value = 'en'
    await nextTick()
    assert.equal(source.data.features.length, 1)
    assert.match(source.data.features[0].properties.label, /Pancho/)
    lang.value = 'bg'
    await nextTick()
    assert.match(source.data.features[0].properties.label, /Панчо/)
    state.period = 'all'
    await nextTick()
    const hub = source.data.features.find(f => f.properties.hub)
    map.events.get('click')({ features: [hub], lngLat: { lng: 23.35, lat: 42.63 } })
    await nextTick()
    assert.equal(state.detail.projects.length, 2)
    map.layers.clear()
    map.removeSource('metro-plans')
    map.events.get('style.load')()
    assert.equal(map.layers.size, 4)
    assert.equal(map.getSource('metro-plans').data.features.length, 23)
    state.toggle()
    assert.equal(state.detail, undefined)
    assert.equal(map.events.size, 0)
    assert.equal(map.getSource('metro-plans'), undefined)
    state.toggle()
    assert.equal(map.layers.size, 4)
  } finally {
    scope.stop()
    globalThis.document = previous
    globalThis.window = prevWindow
  }
  assert.equal(map.events.size, 0)
  assert.equal(map.layers.size, 0)
  assert.equal(map.getSource('metro-stops').data, 'operating stations')
})

test('a failed plan layer rolls back partial changes and can be retried', async t => {
  const map = new FakeMap()
  const scope = effectScope()
  t.mock.method(console, 'warn', () => {})
  const add = t.mock.method(map, 'addLayer')
  add.mock.mockImplementationOnce(() => { throw Error('failed') })
  try {
    const state = scope.run(() => reactive(useMetroPlans(shallowRef(map))))
    state.toggle()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(state.visible, false)
    assert.equal(state.failed, true)
    assert.equal(map.events.size, 0)
    assert.equal(map.getSource('metro-plans'), undefined)
    assert.equal(map.getSource('metro-stops').data, 'operating stations')
    state.toggle()
    assert.equal(map.layers.size, 4)
    assert.equal(state.failed, false)
  } finally { scope.stop() }
})

test('shared plans restore allowlisted filters, leaving old links and other layers alone', async () => {
  const route = reactive({ name: 'map', query: {} })
  const router = { replace({ query }) { route.query = query } }
  mock.module('vue-router', { namedExports: { useRoute: () => route, useRouter: () => router } })
  const { useMapLink } = await import('../src/composables/useMapLink.ts')
  for (const [layers, period, expected] of [['MetroPlans', '2027', '2027'], ['MetroPlans', '2035', '2028'], [undefined, 'all', undefined]]) {
    route.query = { layers, metroPeriod: period, market: 'off', metroQuery: 'Обеля' }
    const map = new FakeMap()
    const scope = effectScope()
    const plans = scope.run(() => reactive(useMetroPlans(shallowRef(map))))
    const hidden = new Proxy({}, { get: () => false })
    const store = new Proxy({
      intelligence: { enabled: new Set(), options: {}, focused: 0 },
      reference: { entries: [], enabled: {}, types: [] },
      osmPois: { showOsmPois: false, setCategory() {} },
      metroPlans: plans,
      mapInstance: map,
      adresLocations: { filters: {}, showAdresLocations: false },
      parking: { showBlueZone: true, showGreenZone: true, showParkingZones: false, showParkingPlans: false },
    }, { get: (obj, key) => obj[key] ?? hidden })
    try {
      const link = scope.run(() => useMapLink(store, shallowRef(false), [], () => {}, shallowRef(true), shallowRef({})))
      await link.restoreMapLink(map, Promise.resolve())
      await nextTick()
      assert.equal(plans.visible, !!expected)
      assert.equal(route.query.metroPeriod, expected)
      assert.equal(route.query.metroQuery, expected ? 'Обеля' : undefined)
      if (expected) {
        plans.period = 'all'
        plans.search = 'М6'
        await nextTick()
        assert.equal(route.query.metroPeriod, 'all')
        assert.equal(route.query.metroQuery, 'М6')
        plans.toggle()
        await nextTick()
        assert.equal(route.query.metroPeriod, undefined)
        assert.equal(route.query.metroQuery, undefined)
      }
    } finally { scope.stop() }
  }
})

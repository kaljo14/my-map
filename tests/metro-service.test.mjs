import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { groupStops, loadService, readMetroLines, writeMetroLines, service, serviceLabel } = await import('../src/composables/metroService.ts')
const { nearest, origin } = await import('../src/composables/metroProximity.ts')
const { default: api } = await import('../src/api/metro.ts')
const plans = await import('../src/data/metro/projects.ts')
const station = (line, id, lng, lat, revision = '7') => ({
  type: 'Feature', properties: {
    line, stop_id: id, stop_name: id, revision, service_date: '2026-12-24',
  }, geometry: { type: 'Point', coordinates: [lng, lat] },
})
const fixture = { type: 'FeatureCollection', features: [
  station('M1', 'M1', 23.26148, 42.72660),
  station('M4', 'M1', 23.26148, 42.72660),
  station('M2', 'M0', 23.27654, 42.74108),
] }

test('a shared stop has one marker and both enabled lines, without rewriting the API response', () => {
  const sites = groupStops(fixture)
  assert.equal(sites.length, 2)
  assert.deepEqual(sites[0].lines, ['M1', 'M4'])
  assert.deepEqual(groupStops(fixture, ['M4'])[0].lines, ['M4'])
  assert.equal(groupStops(fixture, []).length, 0)
  assert.equal(fixture.features.length, 3)
})

test('service and plans remain independent across every timeline and site comparison', () => {
  const pin = { lat: 42.734, lng: 23.2692 }
  const current = nearest(pin, groupStops(fixture))
  for (const period of ['2027', '2028', 'undated', 'all']) {
    const forecast = nearest(pin, plans.plannedSites('en', plans.filterProjects(period)))
    if (period !== 'undated') {
      assert.equal(forecast.site.id, 'pancho')
      assert.equal(forecast.metres, 0)
    }
    assert.deepEqual(nearest(pin, groupStops(fixture)), current)
  }
  assert.ok(current.metres > 900)
  assert.equal(nearest(pin, []), undefined)
  assert.equal(origin({ ...pin, hiddenPin: 'untrusted' }), undefined)
  assert.equal(origin({ lat: null, lng: null }), undefined)
  assert.deepEqual(origin({ lat: 0, lng: 0, resolution: { building_id: 'a', ...pin } }), pin)
})

test('simultaneous consumers share the fetch and an inconsistent refresh preserves good service', async t => {
  const fetch = t.mock.method(api, 'getMetroStops', async () => fixture)
  t.mock.method(console, 'warn', () => {})
  const now = Date.now()
  await Promise.all([loadService(), loadService(), loadService()])
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(service.value, fixture)
  assert.match(serviceLabel.value, /2026-12-24/)
  t.mock.method(Date, 'now', () => now + 16 * 60_000)
  fetch.mock.mockImplementation(async () => ({ ...fixture, features: [...fixture.features, station('M2','X',23,42,'8')] }))
  await loadService()
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(service.value, fixture)
  assert.match(serviceLabel.value, /2026-12-24/)
})

test('individual line and stop filters survive share links, including no lines selected', () => {
  assert.deepEqual(readMetroLines('M3,M4,M3,wrong'), ['M3','M4'])
  assert.deepEqual(readMetroLines('bad'), ['M1','M2','M3','M4'])
  assert.equal(writeMetroLines(readMetroLines('')), undefined)
  for (const lines of [[], ['M1'], ['M2','M4']]) {
    assert.deepEqual(readMetroLines(writeMetroLines(lines)), lines)
  }
})

test('tile revisions follow stops, shared line offsets reset and rollback restores legacy sources', async t => {
  const { effectScope, nextTick, shallowRef } = await import('vue')
  const scope = effectScope()
  const previousWindow = globalThis.window
  const previousService = service.value
  globalThis.window = { location: { origin: 'https://example.org' } }
  t.mock.module('maplibre-gl', { defaultExport: {} })
  t.mock.method(api, 'getMetroStops', async () => fixture)
  try {
    const { useMetroLines } = await import('../src/composables/useMetroLines.ts')
    const layers = new Map(), sources = new Map(), events = new Map()
    const map = {
      getLayer: id => layers.get(id),
      getSource: id => sources.get(id),
      addSource: (id, data) => sources.set(id, data),
      removeSource: id => sources.delete(id),
      addLayer: layer => layers.set(layer.id, layer),
      removeLayer: id => layers.delete(id),
      setLayoutProperty(id, key, value) { layers.get(id).layout[key] = value },
      setPaintProperty(id, key, value) { layers.get(id).paint[key] = value },
      on(type, ...args) {
        assert.ok(!events.has(type))
        events.set(type, args.at(-1))
        return { unsubscribe: () => events.delete(type) }
      },
    }
    const offset = line => layers.get('metro-line-' + line + '-layer').paint['line-offset']
    const tiles = () => sources.get('metro-network').tiles[0]
    service.value = fixture
    const state = scope.run(() => useMetroLines(shallowRef(map)))
    state.toggleMetroVector()
    await nextTick()
    assert.equal(sources.size, 1)
    assert.match(tiles(), /metro_network.*revision=7$/)
    assert.equal(offset('M1')[2], -offset('M4')[2])
    assert.equal(offset('M3'), 0)
    state.toggleMetroLine('M4')
    await nextTick()
    assert.equal(offset('M1'), 0)
    assert.equal(layers.get('metro-line-M4-layer').layout.visibility, 'none')
    service.value = { ...fixture, features: [station('M1', 'M1', 23.2, 42.7, '8')] }
    assert.match(tiles(), /revision=8$/)
    sources.clear()
    layers.clear()
    events.get('style.load')()
    assert.equal(layers.get('metro-line-M4-layer').layout.visibility, 'none')
    service.value = { ...fixture, features: [station('M1', 'M1', 23.2, 42.7, '')] }
    assert.equal(sources.size, 4)
    assert.match(sources.get('metro-line-M1').tiles[0], /metro_line_M1\//)
    state.toggleMetroVector()
    assert.equal(layers.size + sources.size + events.size, 0)
  } finally {
    scope.stop()
    service.value = previousService
    globalThis.window = previousWindow
  }
})

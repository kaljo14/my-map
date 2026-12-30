import { register } from 'node:module'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, nextTick, reactive, shallowRef } from 'vue'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'

register('./source-loader.mjs', import.meta.url)
mock.module('maplibre-gl', { namedExports: {} })
const { areas } = await import('../src/data/parking/areas.ts')
const { parkingFeatures, currentRules, plans, holidayClosure, parseParkingPlan } =
  await import('../src/data/parking/zones.ts')
const { useParkingZones } = await import('../src/composables/useParkingZones.ts')
const { lang } = await import('../src/language.ts')
const { footprint } = await import('../src/composables/buildingPicker.ts')
const shapes = data => data.features.filter(f => f.geometry.type !== 'Point')
const zones = (current = [], proposed) => shapes(parkingFeatures(areas, { current, proposed }, 'en'))

test('current hourly map covers all 34 CGM subzones, preserving both colors and interior label anchors', () => {
  const numbered = color => areas.filter(a => a.current === color && a.subzone).map(a => a.subzone)
  assert.deepEqual(numbered('blue'), [1,2,3,4,5,6,7,10,12,13,14,15,16])
  assert.deepEqual(numbered('green'), [9,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36])
  assert.equal(areas.find(a => a.id === 'academy').subzone, undefined)
  assert.equal(new Set(areas.map(a => a.id)).size, areas.length)
  for (const a of areas) {
    assert.ok(a.bg && a.en && (a.current || a.plan))
    if (a.current) assert.equal(new URL(a.official).protocol, 'https:')
    if (a.plan) assert.ok(plans[a.plan])
    if (a.plan === 'bankya') assert.equal(a.geometry.type, 'LineString')
    else assert.ok(footprint(a.geometry, { lng: a.center[0], lat: a.center[1] }), a.id)
  }
  assert.deepEqual([currentRules.blue.sms, currentRules.green.sms], [1302,1303])
  assert.deepEqual([currentRules.blue.price, currentRules.green.price], [1.02,0.51])
})

test('deadlines stay separate from the current map even for past dates and reclassifications', () => {
  const expected = {
    blue: ['2026-01-05', 8], serdika: ['2026-01-05', 1], west: ['2026-07-01', 9],
    poduyane: ['2026-07-01', 4], bankya: ['2026-07-01', 14],
    izgrev: ['2026-10-01', 5], slatina: ['2026-10-01', 4], studentski: ['2027-01-02', 2],
  }
  for (const [phase, [date, count]] of Object.entries(expected)) {
    assert.equal(plans[phase].deadline, date)
    const group = zones([], phase)
    assert.equal(group.length, count)
    assert.ok(group.every(f => f.properties.planned && !('base' in f.properties)))
  }
  assert.equal(zones(['blue']).length, 13)
  assert.equal(zones(['green']).length, 22)
  assert.equal(zones([], 'all').length, 47)
  assert.equal(zones(['green','blue'], 'all').length, areas.length)
  assert.ok(zones(['green','blue']).every(f => !f.properties.planned))
  const change = zones(['green'], 'blue').filter(f => f.properties.planned)
  assert.equal(change.length, 8)
  for (const f of change) assert.notEqual(f.properties.color, f.properties.base)
  assert.equal(parseParkingPlan('studentski'),'studentski')
  assert.equal(parseParkingPlan('__proto__'),'all')
  assert.equal(parseParkingPlan('2027'),'all')
})

test('holiday closure uses Sofia local dates and ends without changing the zoning', () => {
  for (const [iso, closed] of [
    ['2026-12-23T21:59Z',false], ['2026-12-23T22:00Z',true], ['2026-12-28T21:59Z',true],
    ['2026-12-28T22:00Z',false], ['2026-12-31T22:00Z',true], ['2027-01-03T22:00Z',false],
  ]) assert.equal(holidayClosure(new Date(iso)), closed)
})

class MapStub {
  images = new Set()
  layers = new Map()
  events = new Map()
  on(type,...args) {
    assert.ok(!this.events.has(type))
    this.events.set(type,args.at(-1))
    return { unsubscribe: () => this.events.delete(type) }
  }
  hasImage(id) { return this.images.has(id) }
  addImage(id) { this.images.add(id) }
  removeImage(id) { this.images.delete(id) }
  getStyle() { return { layers: [...this.layers.values()] } }
  getLayer(id) { return this.layers.get(id) }
  addLayer(layer) { this.layers.set(layer.id,layer) }
  removeLayer(id) { this.layers.delete(id) }
  addSource(id, source) { this.source = { ...source, setData(data) { this.data = data } } }
  getSource() { return this.source }
  removeSource() { delete this.source }
}

test('layer toggles and style reloads share one set of click handlers and clear the parking source', async () => {
  const map = new MapStub()
  const scope = effectScope()
  try {
    const state = scope.run(() => reactive(useParkingZones(shallowRef(map))))
    state.toggleParkingZones()
    state.toggleParkingZones()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(map.events.size, 0)
    state.toggleParkingPlans()
    await new Promise(resolve => setImmediate(resolve))
    const style = {
      version: 8, sources: { 'sofia-parking': { type: 'geojson', data: map.source.data } },
      glyphs: 'https://example.org/{fontstack}/{range}.pbf', ...map.getStyle(),
    }
    assert.deepEqual(validateStyleMin(style).map(err => err.message), [])
    state.plan = 'studentski'
    lang.value = 'en'
    await nextTick()
    assert.equal(shapes(map.source.data).length, 2)
    assert.ok(map.source.data.features.some(f => f.properties.label === 'Plan · 60'))
    map.layers.clear()
    map.images.clear()
    map.events.get('style.load')()
    assert.equal(map.layers.size, style.layers.length)
    assert.ok(map.hasImage('parking-stripes'))
    lang.value = 'bg'
    state.toggleParkingZones()
    state.toggleBlueZone()
    await nextTick()
    assert.equal(shapes(map.source.data).length, 24)
    assert.ok(map.source.data.features.some(f => f.properties.label === 'План · 60'))
    state.toggleParkingPlans()
    await nextTick()
    assert.equal(shapes(map.source.data).length, 22)
    state.toggleParkingZones()
    assert.equal(map.source, undefined)
    assert.equal(map.images.size + map.layers.size + map.events.size, 0)
  } finally { scope.stop() }
})

test('shared map restores the zone switches before filters and round-trips the chosen phase', async () => {
  const route = reactive({ name: 'map', query: {
    layers: 'HideBlueZone,ParkingPlans,ParkingZones', parkingPlan: 'bankya', market: 'off',
  } })
  const router = { replace({ query }) { route.query = query } }
  mock.module('vue-router', { namedExports: { useRoute: () => route, useRouter: () => router } })
  const { useMapLink } = await import('../src/composables/useMapLink.ts')
  const map = new MapStub()
  const scope = effectScope()
  try {
    const parking = scope.run(() => reactive(useParkingZones(shallowRef(map))))
    const hidden = new Proxy({}, { get: () => false })
    const store = new Proxy({
      intelligence: { enabled: new Set(), options: {}, focused: 0 },
      reference: { entries: [], enabled: {}, types: [] },
      osmPois: { showOsmPois: false, setCategory() {} },
      parking, mapInstance: map, adresLocations: { filters: {}, showAdresLocations: false },
      toggleParkingZones: parking.toggleParkingZones, toggleBlueZone: parking.toggleBlueZone,
      toggleGreenZone: parking.toggleGreenZone,
    }, { get: (obj, key) => obj[key] ?? hidden })
    const link = scope.run(() => useMapLink(store, shallowRef(false), [], () => {}, shallowRef(true), shallowRef({})))
    await link.restoreMapLink(map, Promise.resolve())
    await nextTick()
    assert.equal(parking.showParkingZones, true)
    assert.equal(parking.showGreenZone, true)
    assert.equal(parking.showBlueZone, false)
    assert.equal(parking.showParkingPlans, true)
    assert.equal(parking.plan, 'bankya')
    parking.plan = 'izgrev'
    await nextTick()
    assert.equal(route.query.parkingPlan, 'izgrev')
    parking.toggleParkingZones()
    await nextTick()
    assert.equal(route.query.layers, 'ParkingPlans')
    parking.toggleParkingPlans()
    await nextTick()
    assert.equal(route.query.parkingPlan, undefined)
    assert.equal(route.query.layers, undefined)
  } finally { scope.stop() }
})

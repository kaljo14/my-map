import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { effectScope, nextTick, shallowRef } from 'vue'
import { createServer } from 'vite'

register('./source-loader.mjs', import.meta.url)
const { layers, parseLayerLink, referenceEntries, reviewDue, withdrawn } =
  await import('../src/composables/layerCatalog.ts')
const { alternatives, offerHit, setupHits } =
  await import('../src/composables/mapHits.ts')

// Freeze the pre-refresh contract independently of the current catalogue.
const original = [
  'AnalysisGrid',
  'GroceryDesert',
  'FootTraffic',
  'MetroVector',
  'MetroPlans',
  'MetroStops',
  'OpportunityHeatmap',
  'OsmPois',
  'ParkingZones',
  'HideBlueZone',
  'HideGreenZone',
  'ParkingPlans',
  'PedestrianNetwork',
  'PedestrianCity',
  'PedestrianCityAlt',
  'PedestrianIntegration',
  'PedestrianMunicipality',
  'PedestrianMunicipalityAlt',
  'PedestrianSegmented',
  'PedestrianSensors',
  'PopulationGrid',
  'BuildingDensityGe',
  'BuildingFootprintGe',
  'BusinessTurnover',
  'CensusAddresses',
  'DemographicForecast',
  'DemographicForecastGe',
  'DevelopmentPotential',
  'FloodRiskHigh',
  'FloodRiskLow',
  'FloodRiskMedium',
  'HealthInfrastructureConcentration',
  'HealthServiceConcentration',
  'Income',
  'MetroCatchments',
  'Neighborhoods',
  'PedestrianSyntax',
  'PopulationPotential',
  'PropertyPrices',
  'ResidentialLoad',
  'ResidentialTypologyGe',
  'SofiaPlanPopulation',
  'UrbanMorphologyGe',
  'Zoning',
  'ZoningParams',
  'TransitStops',
  'BusLines',
  'BusLinesAlt',
  'CyclingNetwork',
  'CyclingNetworkAlt',
  'CyclingPlanned',
  'MetroAccess1200m',
  'MetroAccess800m',
  'RailwayStations',
  'TramLines',
  'TramLinesAlt',
  'TransitAccessDistrict',
  'TransitAccessGe',
  'TrolleybusLines',
  'UltimateFootTraffic',
]
const supported = [
  'MetroVector',
  'MetroPlans',
  'MetroStops',
  'ParkingZones',
  'HideBlueZone',
  'HideGreenZone',
  'ParkingPlans',
  'TransitStops',
  'OsmPois',
  'Neighborhoods',
  'RailwayStations',
]

test('all 60 original keys are accounted for and replacement layers require opt-in', () => {
  const store = {
    parking: {},
    transitStops: {},
    reference: { entries: referenceEntries },
    metroPlans: {},
  }
  const available = layers(store, false).map(([name]) => name)
  const commercial = layers(store, true).map(([name]) => name)
  for (const key of ['ManualRetail', 'Destinations', 'TreeCover']) {
    assert.equal(available.includes(key), false)
    assert.equal(commercial.includes(key), true)
    assert.equal(parseLayerLink(key, false).requested.has(key), false)
    assert.equal(parseLayerLink(key, true).requested.has(key), true)
  }
  assert.equal(original.length, 60)
  assert.equal(withdrawn.size, 49)
  assert.deepEqual(new Set([...supported, ...withdrawn]), new Set(original))
  assert.deepEqual(
    available.filter((k) => original.includes(k)).sort(),
    supported.sort(),
  )
  assert.equal(new Set(available).size, available.length)
  for (const name of original) {
    const { requested, retired } = parseLayerLink(
      'ParkingZones,' + name + ',' + name,
    )
    assert.equal(requested.has(name), supported.includes(name))
    assert.deepEqual(retired, supported.includes(name) ? [] : [name])
  }
  for (const key of [
    'AskingPrices',
    'SurfaceLines',
    'Cycleways',
    'HealthFacilities',
    'Census2021',
    'Population2026',
  ]) {
    assert.ok(available.includes(key))
    assert.equal(parseLayerLink(original.join(',')).requested.has(key), false)
  }
  const link = parseLayerLink('PropertyPrices,MetroStops,ParkingZones')
  assert.deepEqual([...link.requested], ['MetroStops', 'ParkingZones'])
  assert.deepEqual(link.retired, ['PropertyPrices'])
  assert.equal(parseLayerLink('HideBlueZone').requested.size, 0)
  assert.deepEqual([...parseLayerLink('Census2021,Population2026,AskingPrices').requested], ['AskingPrices'])
  assert.deepEqual([...parseLayerLink('Census2021,Population2026').requested], ['Population2026'])
  assert.deepEqual([...parseLayerLink('Census2021').requested], ['Census2021'])
})

test('population editions share the threshold and only one shaded statistic is visible', { timeout: 10000 }, async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false,
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const previousWindow = globalThis.window
  globalThis.window = { location: new URL('http://localhost') }
  t.after(() => { globalThis.window = previousWindow })
  const { useReferenceLayers } = await vite.ssrLoadModule('/src/composables/useReferenceLayers.ts')
  const { askingPrices } = await vite.ssrLoadModule('/src/composables/askingPrices.ts')
  const mounted = new Map()
  const sources = new Map()
  const filters = new Map()
  let layerLoaded
  const map = {
    getSource: (id) => sources.get(id),
    addSource: (id, source) => sources.set(id, source),
    getLayer: (id) => mounted.get(id),
    addLayer(layer) {
      mounted.set(layer.id, layer)
      layerLoaded?.()
    },
    getStyle: () => ({ layers: [] }),
    setLayoutProperty: (id, key, value) => (mounted.get(id)[key] = value),
    setFilter: (id, filter) => filters.set(id, filter),
    on() {},
  }
  const scope = effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() => useReferenceLayers(shallowRef(map), () => [], () => true))
  assert.equal(state.enabled.Population2026, false)
  askingPrices.visible = true
  const loaded = new Promise((resolve) => { layerLoaded = resolve })
  state.toggle('Population2026')
  await loaded
  const id = 'context-Population2026'
  assert.equal(askingPrices.visible, false)
  assert.equal(mounted.get(id).type, 'fill')
  assert.equal(sources.get(id).type, 'geojson')
  const { populationYear, features } = sources.get(id).data
  assert.equal(populationYear, 2026)
  assert.equal(features.length, 1615)
  assert.equal(new Set(features.map((f) => f.id)).size, features.length)
  assert.ok(features.some((f) => f.properties.population >= 5000))
  assert.ok(features.every((f) => Number.isInteger(f.properties.population) && f.properties.population >= 0))

  state.threshold.value = 5000
  await nextTick()
  assert.deepEqual(filters.get(id), ['>=', ['get', 'population'], 5000])
  state.toggle('Census2021')
  assert.equal(mounted.get(id).visibility, 'none')
  assert.deepEqual(filters.get('context-Census2021'), filters.get(id))
  askingPrices.visible = true
  await nextTick()
  assert.equal(mounted.get('context-Census2021').visibility, 'none')
})

test('one click opens one highest priority feature and allows an alternative, tools take precedence', async () => {
  const previous = globalThis.document
  const doc = new EventTarget()
  globalThis.document = doc
  const handlers = {}
  const map = {
    on: (ev, cb) => (handlers[ev] = cb),
    once: (ev, cb) => (handlers[ev] = cb),
    getContainer: () => ({ querySelectorAll: () => [] }),
  }
  let busy = false
  const opened = []
  try {
    setupHits(map, () => busy)
    const click = async () => {
      handlers.click()
      for (const [name, rank] of [
        ['district', 10],
        ['station', 100],
        ['cycleway', 48],
      ]) {
        offerHit(map, {}, rank, name, () => opened.push(name))
      }
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    await click()
    assert.deepEqual(opened, ['station'])
    assert.deepEqual(
      alternatives.value.map((h) => h.label),
      ['cycleway', 'district'],
    )
    alternatives.value[0].open()
    busy = true
    await click()
    assert.deepEqual(opened, ['station', 'cycleway'])
    assert.deepEqual(alternatives.value, [])
    busy = false
    await click()
    doc.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }))
    assert.deepEqual(alternatives.value, [])
  } finally {
    handlers.remove?.()
    globalThis.document = previous
  }
})

test('reviewed context editions contain inspectable features and omit passenger estimates', () => {
  for (const [file, count, type] of [
    ['rail', 25, 'Point'],
    ['cycleways', 678, 'LineString'],
    ['health', 1450, 'Point'],
  ]) {
    const { features } = JSON.parse(
      readFileSync(
        new URL('../src/data/context/' + file + '.json', import.meta.url),
      ),
    )
    assert.equal(features.length, count)
    for (const { properties: p, geometry: g } of features) {
      assert.equal(g.type, type)
      for (const [x, y] of type === 'Point' ? [g.coordinates] : g.coordinates)
        assert.ok(x > 22.8 && x < 24 && y > 42.2 && y < 43.2)
      if (file === 'rail') {
        assert.ok(p.name && p.train)
        assert.deepEqual(Object.keys(p).sort(), ['name', 'train'])
      } else {
        assert.match(p.osm, /^(node|way)\/\d+$/)
        if (file === 'health') assert.ok(p.kind && p.name)
        else assert.ok(p.metres > 0 && g.coordinates.length >= 2)
      }
    }
  }
})

test('dated editions identify overdue reviews at Sofia midnight', () => {
  for (const entry of referenceEntries) {
    assert.equal(reviewDue(entry.review, Date.parse('2026-12-24')), false)
    assert.equal(reviewDue(entry.review, Date.parse('2027-04-01')), true)
  }
  assert.equal(reviewDue('2027-01-19', Date.parse('2027-01-18T21:59Z')), false)
  assert.equal(reviewDue('2027-01-19', Date.parse('2027-01-18T22:00Z')), true)
})

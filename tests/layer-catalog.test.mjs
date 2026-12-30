import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { effectScope, nextTick, shallowRef } from 'vue'
import { createExpression } from '@maplibre/maplibre-gl-style-spec'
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
  'CyclingPlanned',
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

async function referenceMap(t) {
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
    addLayer(layer, before) {
      layer.before = before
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
  const state = scope.run(() => useReferenceLayers(shallowRef(map)))
  const enable = async (key) => {
    const loaded = new Promise((resolve) => { layerLoaded = resolve })
    state.toggle(key)
    await loaded
    return mounted.get('context-' + key)
  }
  return { state, enable, mounted, sources, filters, askingPrices, vite }
}

test('population editions share the threshold and only one shaded statistic is visible', { timeout: 10000 }, async (t) => {
  const { state, enable, mounted, sources, filters, askingPrices } = await referenceMap(t)
  assert.equal(state.enabled.Population2026, false)
  askingPrices.visible = true
  await enable('Population2026')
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

test('planned cycleways have an independent dashed line and wide click target above mapped cycleways', { timeout: 10000 }, async (t) => {
  const { enable, state, mounted, sources } = await referenceMap(t)
  assert.equal('Neighborhoods' in state.enabled, false)
  assert.equal(state.enabled.CyclingPlanned, false)
  const planned = await enable('CyclingPlanned')
  const current = await enable('Cycleways')
  assert.equal(current.before, planned.id)
  assert.equal(planned.type, 'line')
  assert.ok(planned.paint['line-dasharray'])
  assert.notEqual(planned.paint['line-color'], current.paint['line-color'])
  const target = mounted.get(planned.id + '-labels')
  assert.ok(target.paint['line-width'] > planned.paint['line-width'])
  assert.equal(sources.get(planned.id).data.features.length, 51)
  state.toggle('CyclingPlanned')
  assert.equal(planned.visibility, 'none')
  assert.equal(target.visibility, 'none')
  assert.equal(current.visibility, 'visible')
})

test('railway circles grow modestly with traffic and distinguish missing counts', { timeout: 10000 }, async (t) => {
  const { enable, sources, mounted, state } = await referenceMap(t)
  const stations = await enable('RailwayStations')
  const records = sources.get(stations.id).data.features.map(f => f.properties)
  const known = records
    .filter(p => p.passengers != null)
    .sort((a, b) => a.passengers - b.passengers)
  const unknown = records.find(p => p.passengers == null)
  const paint = key => {
    const expression = createExpression(stations.paint[key], 'layers[0].paint.' + key)
    assert.equal(expression.result, 'success')
    return properties => expression.value.evaluate({ zoom: 13 }, { type: 1, properties })
  }
  const radius = paint('circle-radius')
  const color = paint('circle-color')
  const sizes = known.map(radius)
  const middle = sizes[Math.floor(sizes.length / 2)]
  assert.deepEqual(sizes, [...sizes].sort((a, b) => a - b))
  assert.ok(sizes[0] >= 4 && sizes[0] <= 5 && sizes.at(-1) <= 10)
  assert.ok(sizes[0] < middle && middle < sizes.at(-1))
  assert.ok(radius(unknown) > 0)
  assert.notDeepEqual(color(unknown), color(known[0]))
  const hit = mounted.get(stations.id + '-hit')
  assert.ok(hit.paint['circle-radius'] >= sizes.at(-1))
  assert.equal(hit.paint['circle-opacity'], 0)
  state.toggle('RailwayStations')
  assert.equal(hit.visibility, 'none')
  assert.equal((await enable('HealthFacilities')).paint['circle-radius'], 6)
})

test('station labels show dated passenger counts in both languages and preserve unknowns', { timeout: 10000 }, async (t) => {
  const { enable, mounted, sources, vite } = await referenceMap(t)
  const { lang } = await vite.ssrLoadModule('/src/language.ts')
  const stations = await enable('RailwayStations')
  const layer = mounted.get(stations.id + '-labels')
  const records = sources.get(stations.id).data.features.map(f => f.properties)
  const vladaya = records.find(p => p.name === 'гара Владая')
  const central = records.find(p => p.name === 'Централна гара София')
  const unknown = records.find(p => p.name === 'гара Световрачене')
  for (const language of ['bg', 'en']) {
    lang.value = language
    await nextTick()
    const label = createExpression(
      layer['text-field'] ?? layer.layout['text-field'],
      'layers[1].layout.text-field',
    )
    assert.equal(label.result, 'success')
    const render = properties => label.value.evaluate({ zoom: 14 }, { type: 1, properties })
    assert.match(render(central), language === 'bg' ? /4\s470\s278 пътници · 2019/ : /4,470,278 passengers · 2019/)
    assert.match(render(vladaya), /17[\s,]467 .*2016/)
    assert.equal(render(unknown), unknown.name)
  }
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

test('reviewed context editions contain inspectable features and dated railway counts', () => {
  for (const [file, count, type] of [
    ['rail', 25, 'Point'],
    ['cycleways', 678, 'LineString'],
    ['cycling-planned', 51, 'MultiLineString'],
    ['health', 1450, 'Point'],
  ]) {
    const { features } = JSON.parse(
      readFileSync(
        new URL('../src/data/context/' + file + '.json', import.meta.url),
      ),
    )
    assert.equal(features.length, count)
    if (file === 'rail') {
      assert.equal(features.filter(f => f.properties.passengerYear === 2019).length, 15)
      assert.equal(features.filter(f => f.properties.passengerYear === 2016).length, 4)
      assert.equal(features.filter(f => !('passengers' in f.properties)).length, 6)
    }
    for (const { properties: p, geometry: g } of features) {
      assert.equal(g.type, type)
      const points = type === 'Point' ? [g.coordinates] : type === 'MultiLineString' ? g.coordinates.flat() : g.coordinates
      for (const [x, y] of points)
        assert.ok(x > 22.8 && x < 24 && y > 42.2 && y < 43.2)
      if (file === 'rail') {
        assert.ok(p.name && p.train)
        if ('passengers' in p) {
          assert.ok([2016, 2019].includes(p.passengerYear))
          assert.ok([p.arrivals, p.departures].every(n => Number.isInteger(n) && n >= 0))
          assert.equal(p.passengers, p.arrivals + p.departures)
        } else {
          assert.deepEqual(Object.keys(p).sort(), ['name', 'train'])
        }
      } else if (file === 'cycling-planned') {
        assert.ok(p.metres > 0 && g.coordinates.every(part => part.length >= 2))
        assert.equal(typeof p.name, 'string')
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

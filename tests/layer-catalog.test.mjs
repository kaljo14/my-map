import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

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
  const available = layers({
    parking: {},
    transitStops: {},
    reference: { entries: referenceEntries },
    metroPlans: {},
  }).map(([name]) => name)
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
    'ManualRetail',
    'Census2021',
  ]) {
    assert.ok(available.includes(key))
    assert.equal(parseLayerLink(original.join(',')).requested.has(key), false)
  }
  const link = parseLayerLink('PropertyPrices,MetroStops,ParkingZones')
  assert.deepEqual([...link.requested], ['MetroStops', 'ParkingZones'])
  assert.deepEqual(link.retired, ['PropertyPrices'])
  assert.equal(parseLayerLink('HideBlueZone').requested.size, 0)
  assert.equal(
    parseLayerLink('Census2021,AskingPrices').requested.has('Census2021'),
    false,
  )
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

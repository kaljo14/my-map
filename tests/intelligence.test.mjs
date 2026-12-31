import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  createExpression,
  featureFilter,
  validateStyleMin,
} from '@maplibre/maplibre-gl-style-spec'
register('./source-loader.mjs', import.meta.url)
const {
  footfallSource,
  streetSummary,
  streetStyle,
  placeBands,
  streetFilter,
  footfallBands,
  cityBands,
  cityPeak,
  trafficLegend,
  streetSection,
  compareStreets,
} = await import('../src/composables/streetFootfall.ts')
const { parseLayerLink } = await import('../src/composables/layerCatalog.ts')
const {
  businessGroups,
  collisions,
  details,
  filters,
  intelligenceKeys,
  intelligenceParams,
  isShaded,
  sections,
  vectorKeys,
} = await import('../src/composables/intelligence.ts')
const { asFeatures, featureDetails, featureLayers, sourceId } =
  await import('../src/composables/intelligenceFeatures.ts')
const {
  cellIndex,
  displayValue,
  gridLegend,
  raster,
  readGrid,
  sample,
  tileSize,
} = await import('../src/composables/intelligenceGrid.ts')
const read = (name) =>
  readFileSync(new URL('../public/intelligence/' + name, import.meta.url))
const geo = (key) =>
  asFeatures(key, JSON.parse(read(details[key].file + '.json'))).features
const parse = (query) => filters((k) => query[k] ?? '')
const grid = (key) =>
  readGrid(key, Uint8Array.from(read(details[key].file + '.bin')).buffer)

test('each layer is listed once and shared links preserve one shaded surface', () => {
  assert.deepEqual(
    sections.flatMap((group) => group.keys).sort(),
    [...intelligenceKeys].sort(),
  )
  for (const key of intelligenceKeys) {
    assert.deepEqual(
      [...parseLayerLink(key + ',MetroVector', false).requested],
      ['MetroVector'],
    )
    assert.equal(details[key].title.length, 2)
    assert.equal(details[key].note.length, 2)
    const { requested } = parseLayerLink(key + ',Crossings', true)
    assert.ok(requested.has(key) && requested.has('Crossings'))
  }
  const mixed = parseLayerLink(
    ['Census2021', 'Population2026', 'AskingPrices', ...intelligenceKeys].join(
      ',',
    ),
    true,
  ).requested
  assert.ok(mixed.has('AskingPrices'))
  assert.ok(!mixed.has('Census2021') && !mixed.has('Population2026'))
  for (const key of intelligenceKeys)
    assert.equal(mixed.has(key), !isShaded(key))
  const values = {
    geometry: 'areas',
    footfall: '75',
    minPlaces: '25',
    streetBy: 'places',
    destination: 'mall',
    business: 'cafes',
    collision: 'major',
    access: 'mean',
  }
  assert.deepEqual(
    intelligenceParams(new Set(intelligenceKeys), parse(values)),
    values,
  )
  assert.deepEqual(
    Object.values(intelligenceParams(new Set(), parse(values))).filter(Boolean),
    [],
  )
  assert.deepEqual(
    parse({
      geometry: 'constructor',
      footfall: '110',
      minPlaces: '-1',
      streetBy: 'unknown',
      destination: '__proto__',
      business: '../',
      collision: 'toString',
      access: 'yes',
    }),
    parse({}),
  )
})
test('MapLibre accepts every vector style and only destination points produce circles', () => {
  for (const geometry of ['both', 'areas', 'points']) {
    for (const key of vectorKeys) {
      const layers = featureLayers(
        key,
        parse({
          geometry,
          destination: 'mall',
          collision: 'major',
          streetBy: { areas: 'places', points: 'city', both: 'local' }[
            geometry
          ],
          minPlaces: geometry === 'areas' ? '10' : '',
        }),
      )
      const sources = {
        [sourceId(key)]:
          key === 'StreetFootfall'
            ? footfallSource('https://example.com')
            : {
                type: 'geojson',
                data: { type: 'FeatureCollection', features: [] },
              },
      }
      assert.deepEqual(
        validateStyleMin({
          version: 8,
          layers,
          sources,
          glyphs: 'https://example.com/fonts/{fontstack}/{range}.pbf',
        }).map((e) => e.message),
        [],
      )
      if (key !== 'Destinations') continue
      for (const layer of layers) {
        const matches = featureFilter(layer.filter, 'layers[0].filter').filter
        for (const type of [1, 3]) {
          const accepts =
            layer.type === 'circle'
              ? type === 1 && geometry !== 'areas'
              : type === 3 && geometry !== 'points'
          assert.equal(
            matches({ zoom: 14 }, { type, properties: { kind: 'mall' } }),
            accepts,
          )
          assert.equal(
            matches({ zoom: 14 }, { type, properties: { kind: 'school' } }),
            false,
          )
        }
      }
    }
  }
})
test('Sofia snapshots retain credits, IDs, geometry and historical date distinctions', () => {
  const rows = geo('Destinations')
  assert.equal(rows.length, 2485)
  assert.equal(
    rows.filter((f) => f.geometry.type === 'MultiPolygon').length,
    834,
  )
  assert.equal(rows.filter((f) => f.geometry.type === 'Point').length, 1651)
  assert.equal(new Set(rows.map((f) => f.properties.osm)).size, rows.length)
  const mall = rows.find((f) => f.properties.osm === 'way/157740233')
  assert.equal(
    featureDetails('Destinations', mall, 'bg', parse({})).href,
    'https://www.openstreetmap.org/way/157740233',
  )
  assert.equal(geo('Crossings').length, 6775)
  const entrances = geo('Entrances')
  assert.equal(entrances.length, 5133)
  assert.ok(
    entrances.every(
      (f) =>
        !['private', 'no'].includes(f.properties.access) &&
        typeof f.properties.level === 'string',
    ),
  )
  const gates = geo('ParkGates')
  assert.equal(gates.length, 1638)
  assert.equal(gates.filter((f) => f.properties.near === 1).length, 1414)
  assert.equal(geo('HeritageAreas').length, 131)
  assert.match(details.HeritageAreas.title[0], /2009/)
  const reports = geo('CollisionHistory')
  assert.equal(reports.length, 7328)
  assert.equal(
    reports.reduce((sum, f) => sum + f.properties.total, 0),
    17654,
  )
  assert.ok(
    reports.every((f) =>
      Object.keys(collisions).every(
        (k) =>
          Number.isInteger(f.properties[k]) &&
          f.properties[k] >= 0 &&
          f.properties[k] <= f.properties.total,
      ),
    ),
  )
})
test('business candidates keep each ID once, preserve provenance and distinguish unknown status', () => {
  const ids = new Set()
  let unknown = 0
  for (const category of Object.keys(businessGroups)) {
    const payload = JSON.parse(read('candidates-' + category + '.json'))
    const rows = asFeatures('RetailCandidates', payload).features
    for (const { properties: p } of rows) {
      assert.ok(p.name && p.providers && p.licenses && p.id)
      if (p.status === null) unknown++
      ids.add(p.id)
    }
    assert.throws(() =>
      asFeatures('RetailCandidates', { ...payload, release: 'other' }),
    )
  }
  assert.equal(ids.size, 24996)
  assert.ok(unknown > 24000)
  assert.throws(() => asFeatures('Crossings', {}))
})
test('100 m lookup uses metres, seconds, °C and land use classes with independent missing bands', () => {
  const idx = cellIndex(23.321, 42.696)
  assert.equal(idx, 266 * 520 + 214)
  assert.equal(cellIndex(0, 0), -1)
  const schools = grid('PrimarySchools')
  assert.equal(sample(schools, 'PrimarySchools', idx), 332)
  assert.equal(sample(schools, 'PrimarySchools', idx, true), 409)
  assert.equal(sample(schools, 'PrimarySchools', 276 * 520 + 225, true), null)
  assert.equal(sample(schools, 'PrimarySchools', -1), null)
  assert.equal(sample(grid('Residents100m'), 'Residents100m', idx), 68)
  assert.equal(displayValue('HealthAccess', 239, 'en'), '4 min')
  assert.equal(displayValue('EVAccess', 850, 'bg'), '850 м')
  assert.equal(sample(grid('SurfaceHeat'), 'SurfaceHeat', idx), 4.2)
  assert.equal(sample(grid('LandUse'), 'LandUse', idx), 2)
  assert.throws(() => readGrid('EVAccess', new ArrayBuffer(520 * 510 * 2)))
})
test('visible tile pixels and cell picks agree at street scale on the rotated European grid', () => {
  const key = 'LandUse',
    values = grid(key),
    paint = raster(values, key, false)
  const legend = gridLegend(key, 'en')
  for (const z of [11, 15, 18]) {
    const n = 2 ** z
    const x = Math.floor((n * (23.321 + 180)) / 360),
      y = Math.floor(
        (n * (1 - Math.asinh(Math.tan((42.696 * Math.PI) / 180)) / Math.PI)) /
          2,
      )
    const pixels = paint(z, x, y)
    for (let col = 0; col < tileSize; col += 13)
      for (let row = 0; row < tileSize; row += 11) {
        const lng = ((x + (col + 0.5) / tileSize) / n) * 360 - 180
        const lat =
          (Math.atan(
            Math.sinh(Math.PI * (1 - (2 * (y + (row + 0.5) / tileSize)) / n)),
          ) *
            180) /
          Math.PI
        const v = sample(values, key, cellIndex(lng, lat))
        const offset = (row * tileSize + col) * 4
        const actual = Buffer.from(
          pixels.subarray(offset, offset + 4),
        ).toString('hex')
        assert.equal(
          actual,
          v == null ? '00000000' : legend[v - 1].color.slice(1) + 'ff',
        )
      }
  }
})

test('the property map omits the business catalogue and never activates its sources', async () => {
  const { effectScope, reactive, shallowRef } = await import('vue')
  const { layers } = await import('../src/composables/layerCatalog.ts')
  const { useIntelligence } =
    await import('../src/composables/useIntelligence.ts')
  const { useCommercialSearch } =
    await import('../src/composables/useCommercialSearch.ts')
  const scope = effectScope()
  try {
    const instance = shallowRef(null)
    const reference = { entries: [], enabled: reactive({}) }
    const search = useCommercialSearch(instance, () => [])
    const intelligence = scope.run(() =>
      useIntelligence(instance, reference, search),
    )
    // No map calls at all are expected when restoring this workspace.
    instance.value = Object.freeze({})
    const store = {
      reference,
      intelligence,
      metroPlans: {},
      parking: {},
      transitStops: {},
    }
    const plain = layers(store).map(([key]) => key)
    const business = layers(store, true).map(([key]) => key)
    for (const key of intelligenceKeys) {
      assert.ok(!plain.includes(key))
      assert.ok(business.includes(key))
      intelligence.toggle(key)
    }
    assert.equal(intelligence.enabled.size, 0)
    assert.equal(intelligence.pending.size, 0)
    assert.equal(search.at([23.321, 42.696]), undefined)
  } finally {
    scope.stop()
  }
})

test('street filters distinguish missing evidence from low traffic and preserve only declared thresholds', () => {
  for (const value of ['0', '50', '75', '90', '95']) {
    const min = parse({ footfall: value }).footfall
    assert.equal(min, Number(value))
    for (const score of [0, 1, 24, 25, 49, 50, 74, 75, 94, 95, 100]) {
      const layer = streetFilter(min, !score)
      const visible = featureFilter(layer, 'layers[0].filter').filter
      assert.equal(
        visible({ zoom: 16 }, { type: 2, properties: { local: score } }),
        score >= min,
      )
      const en = streetSummary(score, 'en'),
        bg = streetSummary(score, 'bg')
      assert.notEqual(en.label, bg.label)
      if (score === 0) {
        assert.equal(en.label, 'Insufficient data')
        continue
      }
      assert.equal(en.color, cityBands.findLast((b) => b.min <= score).color)
      assert.ok(en.label.includes(score + '/100'))
    }
  }
  for (const footfall of ['1', '-1', '25', '50.0', '95x', '100'])
    assert.equal(parse({ footfall }).footfall, 0)
})

test('a local hotspot keeps its colour and filter on old links while the city view uses its Sofia rating', () => {
  const properties = {
    local: 96,
    score: 56,
    density: 10,
    corridor: 4,
    shops: 12,
    food: 4,
    services: 11,
    attractions: 6,
  }
  const point = streetSection({ id: 51392, properties }, [23.259257, 42.71475])
  assert.equal(point.local, 96)
  assert.equal(point.score, 56)
  assert.equal(point.density, 10)
  assert.equal(point.corridor, 4)
  assert.equal(streetSummary(point.local, 'en', true).label, 'Local hotspot')
  const enabled = new Set(['StreetFootfall'])
  for (const [streetBy, band, width] of [
    [undefined, footfallBands[4], 4.8],
    ['city', cityBands[2], 2.5],
    ['places', placeBands[2], 2.5],
  ]) {
    const options = parse({ streetBy, footfall: '95', minPlaces: '25' })
    assert.equal(intelligenceParams(enabled, options).streetBy, streetBy)
    const layer = featureLayers('StreetFootfall', options).find(
      (layer) => layer.id === sourceId('StreetFootfall'),
    )
    const feature = { type: 2, properties }
    const visible = featureFilter(layer.filter, 'layers[1].filter').filter
    assert.equal(visible({ zoom: 15 }, feature), streetBy !== 'city')
    const paint = (key) =>
      createExpression(
        layer.paint[key],
        'layers[1].paint.' + key,
      ).value.evaluate({ zoom: 15 }, feature)
    assert.equal(paint('line-color'), band.color)
    assert.equal(paint('line-width'), width)
  }
})

test('main street outlines and names follow visible sections and keep their original colours', () => {
  const properties = {
    main: 2,
    local: 96,
    score: 56,
    shops: 12,
    food: 4,
    services: 11,
    attractions: 6,
    name: 'Neighbourhood street',
  }
  const feature = { type: 2, properties }
  assert.equal(streetSection(feature, [23.259, 42.714]).main, true)
  for (const [streetBy, footfall, minPlaces, show] of [
    ['local', '95', '25', true],
    ['local', '95', '50', false],
    ['city', '50', '25', true],
    ['city', '75', '25', false],
    ['places', '50', '25', false],
  ]) {
    const layers = featureLayers(
      'StreetFootfall',
      parse({ streetBy, footfall, minPlaces }),
    )
    const outline = layers.find((layer) => layer.id.endsWith('-outline'))
    const label = layers.find((layer) => layer.type === 'symbol')
    const matches = (layer, main) =>
      featureFilter(layer.filter, 'layers[0].filter').filter(
        { zoom: 15 },
        { type: 2, properties: { ...properties, main } },
      )
    assert.equal(matches(outline, 0), false)
    assert.equal(matches(outline, 1), show)
    assert.equal(matches(outline, 2), show)
    assert.equal(matches(label, 1), false)
    assert.equal(matches(label, 2), show)
    const style = streetStyle(streetBy)
    const evaluate = (rule, main) =>
      createExpression(rule, 'test').value.evaluate(
        { zoom: 15 },
        { properties: { ...properties, main } },
      )
    assert.equal(evaluate(style.color, 2), evaluate(style.color, 0))
    for (const rule of [style.width, style.order])
      assert.equal(evaluate(rule, 1) > evaluate(rule, 0), streetBy !== 'places')
  }
})

test('destination threshold matches the card and ignores transit and mall tenants', () => {
  for (const minPlaces of ['0', '10', '25', '50', '100'])
    assert.equal(parse({ minPlaces }).minPlaces, Number(minPlaces))
  for (const minPlaces of ['1', '-10', '10x', '25.0', '01', '500'])
    assert.equal(parse({ minPlaces }).minPlaces, 0)
  const properties = {
    local: 75,
    score: 80,
    shops: 10,
    food: 6,
    services: 4,
    attractions: 5,
    transit: 9,
    indoor: 99,
    near: 2,
  }
  const section = streetSection({ id: 9, properties }, [23.32, 42.69])
  assert.equal(section.id, 9)
  assert.equal(section.total, 25)
  const visible = (p) =>
    featureFilter(streetFilter(75, !p.local, 25), 'layers[0].filter').filter(
      { zoom: 16 },
      { type: 2, properties: p },
    )
  assert.equal(visible(properties), true)
  assert.equal(visible({ ...properties, local: 0, score: 0 }), false)
  assert.equal(visible({ ...properties, local: 74 }), false)
  assert.equal(visible({ ...properties, shops: 9 }), false)
})

test('street comparisons flag close scores, missing evidence and conflicting indicators', () => {
  const a = { id: 1, score: 85, total: 40, low: 80, high: 89, risk: 0, road: 1 }
  const b = { id: 2, score: 65, total: 20, low: 60, high: 70, risk: 0, road: 0 }
  assert.equal(compareStreets(a, a), 'same')
  assert.equal(compareStreets(a, b), 'first')
  assert.equal(compareStreets(b, a), 'second')
  for (const [changes, expected] of [
    [{ score: 0 }, 'missing'],
    [{ score: 66 }, 'close'],
    [{ score: 85 }, 'close'],
    [{ total: 40 }, 'diverge'],
    [{ total: 41 }, 'diverge'],
    [{ risk: 2 }, 'verify'],
    [{ road: 2 }, 'verify'],
    [{ high: 80 }, 'overlap'],
  ]) {
    assert.equal(compareStreets(a, { ...b, ...changes }), expected)
    assert.equal(compareStreets({ ...b, ...changes }, a), expected)
  }
})

test('city peaks stand out above local hotspots without overriding destination counts', () => {
  for (const by of ['local', 'city']) {
    const style = streetStyle(by)
    const feature = { properties: { local: 95, score: 90 } }
    const width = createExpression(style.width, 'layers[1].paint.line-width')
    const color = createExpression(style.color, 'layers[1].paint.line-color')
    assert.equal(color.value.evaluate({}, feature), cityPeak.color)
    assert.equal(width.value.evaluate({ zoom: 15 }, feature), 7)
    const legend = trafficLegend(by)
    assert.equal(legend.at(-1).color, cityPeak.color)
    assert.equal(legend.at(-1).min, 90)
    feature.properties.score = 89
    assert.notEqual(color.value.evaluate({}, feature), cityPeak.color)
  }
})

test('street colour and drawing order use the selected measure at each threshold', () => {
  for (const by of ['local', 'city', 'places']) {
    const style = streetStyle(by)
    const color = createExpression(style.color, 'layers[0].paint.line-color')
    const order = createExpression(
      style.order,
      'layers[0].layout.line-sort-key',
    )
    assert.equal(color.result, 'success')
    assert.equal(order.result, 'success')
    const bands = { places: placeBands, local: footfallBands, city: cityBands }[
      by
    ]
    for (const shops of [
      0, 9, 10, 11, 24, 25, 35, 36, 49, 50, 74, 75, 94, 95, 99, 100, 391,
    ]) {
      const properties = {
        shops,
        food: 0,
        attractions: 0,
        services: 0,
        indoor: 99,
        transit: 23,
        score: Math.max(1, 100 - shops),
        local: Math.min(100, shops),
      }
      const expected =
        by === 'places'
          ? shops
          : by === 'city'
            ? properties.score
            : properties.local
      const peak = by !== 'places' && properties.score >= cityPeak.min
      const drawOrder = order.value.evaluate({}, { properties })
      if (peak) assert.ok(drawOrder > 100)
      else assert.equal(drawOrder, expected)
      assert.equal(
        color.value.evaluate({}, { properties }),
        peak ? cityPeak.color : bands.findLast((b) => b.min <= expected).color,
      )
    }
  }
})

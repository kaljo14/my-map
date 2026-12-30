import assert from 'node:assert/strict'
import { register } from 'node:module'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

register('./source-loader.mjs', import.meta.url)
const {
  parseSections,
  nearestSection,
  network,
  fractionalCell,
  difference,
  scoutSections,
  scoutSeed,
  expansionMap,
} = await import('../src/components/sites/expansion.ts')
const { groupOffers, inventoryUrl, searchParams, fetchGroup } =
  await import('../src/components/sites/expansionOffers.ts')
const { freshSite } = await import('../src/components/sites/site.ts')
const { readBusinessMarket } = await import('../src/api/businessMarket.ts')
const { readGrid, cellIndex } = await import('../src/composables/intelligenceGrid.ts')
const { inside } = await import('../src/api/districts.ts')
const http = (await import('../src/api/httpClient.ts')).default
const source = (name) => readFileSync(new URL('../public/intelligence/' + name, import.meta.url))
const streetData = JSON.parse(source('expansion.json'))
const sections = parseSections(streetData)
const grid = readGrid('Residents100m', Uint8Array.from(source('population.bin')).buffer)
const a = { lng: 23.321358, lat: 42.697796 },
  b = { lng: 23.320037, lat: 42.692313 }
const c = { lng: 23.327, lat: 42.694 },
  d = { lng: 23.328, lat: 42.691 }
const reference = nearestSection(sections, a).section
const options = { focus: -1, maxOverlap: 25, query: '', byReach: false }

test('population reach matches independent EPSG:3035 cell-centre sums for two overlapping branches and two proposals', () => {
  // Cross-checked by transforming the four pins in pyproj and testing all
  // 265,200 centres with the 500 m Euclidean predicate in projected metres.
  const projected = fractionalCell(a)
  assert.ok(Math.abs(projected.col - 214.74105) < 0.003 && Math.abs(projected.row - 264.39414) < 0.003)
  const cov = network(grid, 500, [a, b, a])
  assert.equal(cov.population, 14350)
  assert.deepEqual(cov.reach([a]), { total: 5788, shared: 5788, added: 0, overlap: 100 })
  assert.equal(cov.reach([c]).added, 3630)
  assert.equal(cov.reach([d]).added, 6050)
  const both = cov.reach([c, d, c])
  assert.deepEqual(both, { total: 10966, shared: 4052, added: 6914, overlap: (100 * 4052) / 10966 })
  assert.equal(network(grid, 500, [a, b, c, d]).population, cov.population + both.added)
  assert.equal(network(grid, 500, []).reach([b]).added, 10039)
  assert.ok(network(grid, 250, [a]).population < network(grid, 750, [a]).population)
})
test('missing cells suppress incomplete results while zero population remains valid', () => {
  const sparse = grid.slice()
  sparse[cellIndex(a.lng, a.lat)] = 65535
  assert.equal(network(sparse, 500, [a]), undefined)
  const none = network(sparse, 500, [])
  assert.equal(none.reach([a]), undefined)
  assert.equal(none.reach([b, a]), undefined)
  assert.equal(none.reach([{ lat: 90, lng: 90 }]), undefined)
  assert.deepEqual(network(new Uint16Array(grid.length), 500, []).reach([a]), {
    total: 0,
    shared: 0,
    added: 0,
    overlap: null,
  })
})
test('named street sample is deduplicated and matches the grid, with no synthetic fallback', () => {
  assert.equal(new Set(sections.map((s) => s.id)).size, 7067)
  assert.equal(reference.name, 'Георг Вашингтон')
  assert.equal(reference.district, 'Център')
  assert.deepEqual(reference.counts, [179, 27, 64, 20, 11, 953])
  assert.equal(nearestSection(sections, { lat: 1, lng: 2 }), undefined)
  assert.throws(() => parseSections({ ...streetData, rows: streetData.rows.slice(1) }))
  assert.throws(() => parseSections({ ...streetData, rows: [[], ...streetData.rows.slice(1)] }))
  for (const section of sections) {
    assert.ok(section.nearby <= section.counts.slice(0, 4).reduce((a, b) => a + b, 0))
    const { row, col } = fractionalCell(section)
    assert.equal(Math.floor(row) * 520 + Math.floor(col), cellIndex(section.lng, section.lat))
  }
})
test('similar streets obey focus, separation, coverage, search and ordering', () => {
  const cov = network(grid, 500, [a, b])
  const matches = scoutSections(sections, reference, cov, options)
  assert.ok(matches.length > 5)
  assert.equal(matches.length, new Set(matches.map((m) => m.street.name)).size)
  assert.ok(
    matches.every(
      ({ area, gap }, i) => area.added > 0 && area.overlap <= 25 && gap <= 0.5 && (!i || gap >= matches[i - 1].gap),
    ),
  )
  const next = matches[0].street
  const updated = network(grid, 500, [a, b, next])
  const more = scoutSections(sections, reference, updated, { ...options, maxOverlap: 0, byReach: true })
  assert.ok(more.length > 0)
  assert.ok(
    more.every(
      ({ street, area }, i) =>
        area.shared === 0 && street.id !== next.id && (!i || area.added <= more[i - 1].area.added),
    ),
  )
  const named = scoutSections(sections, reference, cov, { ...options, query: next.name })
  assert.equal(named[0].street.id, next.id)
  assert.deepEqual(scoutSections(sections, reference, cov, { ...options, query: 'not-a-street-004' }), [])
  const other = { ...reference, counts: [0, ...reference.counts.slice(1)] }
  assert.equal(difference(reference, reference, -1), 0)
  assert.ok(difference(reference, other, 0) > difference(reference, other, -1))
})
test('target pins stay tentative, business map and listing links round-trip coordinates in their correct order', () => {
  const seed = scoutSeed(reference)
  const row = freshSite(seed)
  assert.equal(row.data.location.evidence, 'candidate')
  assert.equal(row.data.sources.length, 0)
  assert.deepEqual(seed.point, { lat: reference.lat, lng: reference.lng })
  const map = new URL(expansionMap(reference), 'https://example.test')
  assert.equal(map.pathname, '/business')
  assert.equal(+map.searchParams.get('lng'), reference.lng)
  assert.equal(+map.searchParams.get('lat'), reference.lat)
  assert.deepEqual(JSON.parse(map.searchParams.get('pins')), [[reference.lng, reference.lat]])
  const open = (url) =>
    readBusinessMarket(
      Object.fromEntries(new URL(url, 'https://example.test').searchParams),
      Date.now(),
      'inventory',
    )
  const s = { type: 'Shop', sale: false, street: reference, radius: 500, district: reference.district }
  const pinned = open(inventoryUrl(s, false, { source: 'address', offer_id: 81 }))
  assert.equal(pinned.selected, 'address:81')
  assert.equal(pinned.market, 'rent')
  assert.equal(pinned.filters.location, 'mapped')
  assert.equal(pinned.filters.district, '')
  assert.ok(inside([reference.lng, reference.lat], pinned.filters.polygon))
  assert.equal(inside([23, 42], pinned.filters.polygon), false)
  const calls = open(inventoryUrl({ ...s, sale: true }, true))
  assert.equal(calls.market, 'sale')
  assert.equal(calls.filters.location, 'none')
  assert.equal(calls.filters.district, 'Център')
  assert.equal(calls.filters.polygon.length, 0)
  assert.throws(() => searchParams({ ...s, type: 'Apartments' }, false))
  assert.throws(() => searchParams({ ...s, district: '' }, true))
})
test('active commercial previews separate verified units, possible pins and unplaced leads, and preserve pagination', async (t) => {
  const s = { type: 'Shop', sale: false, street: reference, radius: 500, district: reference.district }
  const shop = {
    lifecycle: 'active',
    property_type: 'Магазин',
    source: 'address',
    offer_id: 81,
    neighborhood: 'Център',
  }
  const near = { ...shop, ...a, offer_id: 82 }
  const confirmed = { ...near, offer_id: 83, resolution: { status: 'unit_confirmed' } }
  const mixed = [
    shop,
    near,
    confirmed,
    { ...near, property_type: 'Office' },
    { ...near, property_type: 'Двустаен апартамент' },
    { ...near, lifecycle: 'withdrawn' },
    { ...shop, missing_count: 1 },
    { ...shop, neighborhood: 'Младост 1' },
    { ...near, lng: 23.4 },
  ]
  assert.deepEqual(
    groupOffers(s, false, mixed).map((r) => r.offer.offer_id),
    [83, 82],
  )
  assert.deepEqual(groupOffers(s, true, mixed), [{ offer: shop, metres: null, confirmed: false }])
  t.mock.method(http, 'get', async (url) => {
    const params = new URL(url, 'https://example.test').searchParams
    assert.equal(params.get('type'), 'Shop')
    assert.equal(params.get('location'), 'mapped')
    return Response.json(
      { offers: [near], next_offer: { after_source: 'address', after_offer: '82' } },
      { headers: { 'X-Market-View': 'inventory' } },
    )
  })
  const p = await fetchGroup(s, false, new AbortController().signal)
  assert.equal(p.matches.length, 1)
  assert.equal(p.more, true)
})

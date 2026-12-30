import { register } from 'node:module'
import assert from 'node:assert/strict'
import { test } from 'node:test'
register('./source-loader.mjs', import.meta.url)

const { freshSite } = await import('../src/components/sites/site.ts')
const { nearbyCategories } =
  await import('../src/components/monitor/shopSite.ts')
const {
  pinRequest,
  complete,
  comparisonCsv,
  fetchAnalysis,
  rentalOptions,
  fetchRates,
  parkingLabel,
  reasonLabel,
} = await import('../src/components/sites/comparison.ts')

const point = { lng: 23.32, lat: 42.69 }
const unit = freshSite({ name: 'Private name', point })
unit.data.notes = 'Private notes'
unit.data.location.reviewer = 'Private evidence'
unit.data.location.point.precision = 'Private detail'

test('only ordered Sofia pin pairs reach the spatial query, including units with the same entrance', () => {
  const b = freshSite({ point: { lng: 23.34, lat: 42.65 } })
  assert.deepEqual(pinRequest([unit, b, unit]), {
    view: 'site-analysis',
    pins: '[[23.32,42.69],[23.34,42.65],[23.32,42.69]]',
  })
  for (const n of [1, 2, 5]) assert.ok(pinRequest(Array(n).fill(unit)))
  for (const rows of [
    [],
    Array(6).fill(unit),
    [freshSite()],
    [unit, freshSite({ point: { lng: 23.7, lat: 42.65 } })],
  ])
    assert.equal(pinRequest(rows), undefined)
})

const date = '2026-03-16T04:20:00Z'
const site = {
  index: 1,
  categories: nearbyCategories.map(({ id }, i) => ({
    category: id,
    records: i === 3 ? 0 : 3,
    count: i === 3 ? null : i === 0 ? 1 : 0,
    source: 'places',
    method: 'operational_records',
    oldest: date,
    latest: date,
    reason: i === 3 ? 'no_data' : null,
    businesses:
      i === 0
        ? [
            {
              id: 'public',
              name: '=A1,"Store"',
              metres: 12,
              seen: date,
              ...point,
            },
          ]
        : [],
  })),
  population: {
    source: 'population_grid',
    method: 'area_weighted',
    estimate: null,
    cells: 4,
    coverage_pct: 94.5,
    reason: 'partial_coverage',
  },
  transit: {
    source: 'gtfs_stops',
    method: 'stop_platform_records',
    count: 0,
    records: 30,
    stops: [],
    feed_start: '20260301',
    feed_end: '20261101',
  },
  parking: {
    source: 'sofiaplan_parking',
    method: 'covers_pin',
    zones: [],
    reason: null,
  },
}
const report = { analysed_at: date, radius: 500, sites: [site] }
test('spatial results and CSV retain the selection order when omitting unpinned leads', async (t) => {
  const http = (await import('../src/api/httpClient.ts')).default
  const post = t.mock.method(http, 'post', async (_url, body) => {
    assert.deepEqual(body, {view:'site-analysis', pins:'[[23.32,42.69]]'})
    return Response.json(report,{headers:{'X-Market-View':'site-analysis'}})
  })
  const unplaced = freshSite({name:'Unplaced private lead'})
  const signal = new AbortController().signal
  const mixed = await fetchAnalysis([unplaced, unit], signal)
  assert.equal(mixed.sites[0].index, 2)
  const csv = comparisonCsv(mixed,['missing',shop],{})
  assert.ok(csv.includes('"' + date + '","2","shop_ask"'))
  assert.ok(!csv.includes('Private') && !csv.includes('Unplaced'))
  await assert.rejects(fetchAnalysis([unplaced], signal))
  assert.equal(post.mock.callCount(),1)
})
const shop = {
  category: 'Shop',
  area: 130,
  vat: 'included',
  rate: 11,
  median: 15,
  sample: 10,
  oldest: date,
  latest: date,
  district: 'District',
}

test('ordered and complete responses preserve missing, partial and true zero coverage', () => {
  assert.ok(complete(report, 1))
  assert.ok(!complete(report, 2))
  assert.ok(!complete({ ...report, radius: 1000 }, 1))
  assert.ok(!complete({ ...report, analysed_at: 'unknown' }, 1))
  for (const patch of [
    { index: 2 },
    { categories: site.categories.slice(1) },
    { categories: [...site.categories].reverse() },
    { parking: { zones: ['red'] } },
    { population: { ...site.population, estimate: 2000 } },
    { transit: { ...site.transit, count: 3 } },
    { transit: { ...site.transit, records: 0 } },
  ])
    assert.equal(
      complete({ ...report, sites: [{ ...site, ...patch }] }, 1),
      false,
    )
  assert.notEqual(
    parkingLabel(site.parking),
    parkingLabel({ zones: null, reason: 'no_data' }),
  )
  assert.notEqual(
    reasonLabel(site.population),
    reasonLabel({ reason: 'overlapping_cells' }),
  )
})

test('district rates use linked rentals once, preserve sparse samples and reject mixed revisions', async () => {
  const row = freshSite()
  row.data.sources = [
    { kind: 'manual', key: 'manual:1' },
    { kind: 'sale', key: 'imot:2' },
    { kind: 'rent', key: 'imot:123', label: 'Shop' },
    { kind: 'rent', key: 'other:4' },
    { kind: 'rent', key: 'imot:1:2' },
  ]
  assert.deepEqual(rentalOptions(row), [{ value: 'imot:123', label: 'Shop' }])
  const calls = []
  const page = async (sale, view, query) => {
    assert.equal(sale, false)
    assert.equal(view, 'comparables')
    calls.push(Object.fromEntries(query))
    return { comparison: { ...shop, sample: 9 }, version: 'v1' }
  }
  const signal = new AbortController().signal
  const rates = await fetchRates(
    ['imot:123', 'imot:123', 'choose', '', 'manual:1'],
    signal,
    page,
  )
  assert.deepEqual(calls, [
    { offer_source: 'imot', offer: '123', band: '20', limit: '1' },
  ])
  assert.equal(rates[0].median, null)
  assert.equal(rates[0].rate, 11)
  assert.deepEqual(rates.slice(2), ['choose', 'unlinked', 'unavailable'])
  assert.deepEqual(
    await fetchRates(['imot:1', 'imot:2'], signal, async (_, __, q) => ({
      comparison: shop,
      version: q.get('offer'),
    })),
    ['failed', 'failed'],
  )
  assert.deepEqual(
    await fetchRates(['imot:2'], signal, async () => ({
      comparison: { ...shop, category: 'Office' },
    })),
    ['unavailable'],
  )
  assert.deepEqual(
    await fetchRates(['imot:2'], signal, async () => {
      throw Error('offline')
    }),
    ['failed'],
  )
})

test('dated CSV preserves counts and roles, protects formula-like names, and excludes private fields and coordinates', () => {
  const csv = comparisonCsv(report, [shop], {
    'grocery store': 'both',
    gym: 'anchor',
  })
  assert.match(csv, /"2026-03-16T04:20:00Z","1","grocery store","both","1"/)
  assert.match(csv, /"gym","anchor","0"/)
  assert.match(csv, /"carwash","context",""/)
  assert.match(csv, /"94.5","partial_coverage"/)
  assert.match(csv, /"'=A1,""Store"""/)
  assert.match(csv, /"district_rent","","15","EUR\/m²\/month","10"/)
  assert.doesNotMatch(csv, /23\.32|42\.69|Private|manual:|imot:/)
})

test('hourly service preserves true zero, supports older snapshots and exports each dated hour', () => {
  const hourly = Array.from({ length: 25 }, () => ({ trips: 0, routes: 0 }))
  hourly[8] = { trips: 4, routes: 2 }
  hourly[24] = { trips: 1, routes: 1 }
  const transit = {
    ...site.transit,
    count: 1,
    stops: [{ id: 'B', name: 'Stop', metres: 42 }],
    service_date: '2026-03-16',
    reason: null,
    hourly,
  }
  const withTransit = (patch) => ({
    ...report,
    sites: [{ ...site, transit: { ...transit, ...patch } }],
  })
  assert.ok(complete(withTransit({}), 1))
  assert.ok(complete(withTransit({ hourly: null }), 1))
  assert.ok(complete(report, 1))
  assert.equal(complete(withTransit({ hourly: hourly.slice(0, 23) }), 1), false)
  assert.equal(complete(withTransit({ service_date: '2026-03-15' }), 1), false)
  assert.equal(
    complete(withTransit({ hourly: [...hourly, { trips: 2, routes: 3 }] }), 1),
    false,
  )
  assert.equal(complete(withTransit({ hourly: [...hourly, null] }), 1), false)
  const csv = comparisonCsv(withTransit({}), [], {})
  assert.ok(csv.includes('ЦГМ / Столична община GTFS · https://www.sofia.bg/en/transport-data'))
  assert.ok(csv.includes('https://urbandata.sofia.bg/dataset/gtfs-static'))
  assert.doesNotMatch(csv, /GTFS .*creativecommons\.org\/licenses\/by\/4\.0/)
  assert.match(csv, /"surface_service","","4","trips".*08:00–09:00/)
  assert.match(csv, /"surface_service","","2","routes".*08:00–09:00/)
  assert.match(csv, /"surface_service","","1","routes".*00:00–01:00 \(\+1\)/)
  assert.doesNotMatch(comparisonCsv(report, [], {}), /surface_service/)
})

test('mapped footprints remain separate from verified businesses and withhold uncovered circles', () => {
  const d = {
    source: 'sofia_destinations_20261226', method: 'nearest_mapped_area', vintage: '2026-12-26',
    count: 1, records: 834, reason: null, areas: [{id:'way/123',name:'Mall',kind:'mall',metres:0}],
  }
  const sample = (destinations) => ({...report,sites:[{...site,destinations}]})
  assert.ok(complete(sample(d),1))
  assert.ok(!complete(sample({...d,areas:[{...d.areas[0],metres:501}]}),1))
  assert.ok(!complete(sample({...d,reason:'partial_coverage'}),1))
  assert.ok(complete(sample({...d,reason:'partial_coverage',count:null,areas:[]}),1))
  assert.match(comparisonCsv(sample(d),['unavailable'],{}),/destination_area".*way\/123/)
})

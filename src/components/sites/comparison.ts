import { kinds } from '@/composables/intelligence'
import http from '@/api/httpClient'
import { fetchMarketPage, type MarketPage } from '@/api/monitor'
import { portals } from '@/api/monitorLink'
import { tr } from '@/language'
import { businessSelector } from '@/businessSelector'
import { isCommercialOffer } from '@/composables/commercialListings'
import { hourLabel, sofiaDate } from '@/composables/surfaceService'
import { inSofia, nearbyCategories, type NearbyRow } from '../monitor/shopSite'
import { visibleSite, type SiteRow } from './site'

interface Layer {
  source: string
  method: string
  reason: 'no_data' | 'overlapping_cells' | 'partial_coverage' | 'conflicting_zones' | null
}
export interface Analysis {
  radius: 500
  analysed_at: string
  sites: {
    index: number
    categories: (NearbyRow & Layer & { oldest: string | null })[]
    population: Layer & { estimate: number | null; cells: number; coverage_pct: number | null; vintage: string | null }
    destinations?: Layer & {
      records: number
      count: number | null
      vintage: string
      areas: { id: string; kind: keyof typeof kinds; name: string; metres: number }[]
    }
    transit: Layer & {
      count: number | null
      records: number
      stops: { id: string; name: string; metres: number }[]
      feed_start: string | null
      feed_end: string | null
      service_date: string | null
      hourly?: { trips: number; routes: number }[] | null
    }
    parking: Layer & { zones: ('green' | 'blue')[] | null; vintage: string | null; records?: number }
  }[]
}

export const roleOptions = [
  { value: 'context', label: 'Context only' },
  { value: 'anchor', label: 'Anchor' },
  { value: 'competitor', label: 'Competitor' },
  { value: 'both', label: 'Both roles' },
] as const
export type Role = (typeof roleOptions)[number]['value']
export type Roles = Record<string, Role>
export function reasonLabel(layer: Layer) {
  if (layer.reason === 'overlapping_cells') return tr('Overlapping grid cells')
  if (layer.reason === 'partial_coverage') return tr('Incomplete grid')
  if (layer.reason === 'conflicting_zones') return tr('Conflicting zone labels')
  return tr('No data')
}
export function parkingLabel(layer: Analysis['sites'][number]['parking']) {
  if (!layer.zones) return reasonLabel(layer)
  if (!layer.zones.length) return tr('No mapped zone')
  return layer.zones[0] === 'green' ? tr('Green zone') : tr('Blue zone')
}

// Never send private record IDs, notes, labels or evidence to the spatial query.
export function pinRequest(rows: SiteRow[]) {
  if (!rows.length || rows.length > 5) return
  const pins: number[][] = []
  for (const { data } of rows) {
    const p = data.location.point
    if (!p || !inSofia(p) || !visibleSite(data)) return
    pins.push([p.lng, p.lat])
  }
  return { view: 'site-analysis', pins: JSON.stringify(pins) }
}
function count(n: number) {
  return Number.isSafeInteger(n) && n >= 0
}
function validHours(t: Analysis['sites'][number]['transit'], at: string) {
  if (t.hourly == null) return true
  return (
    t.count !== null && t.reason === null && t.service_date === sofiaDate(new Date(at)) &&
    Array.isArray(t.hourly) && t.hourly.length >= 24 && t.hourly.length <= 48 &&
    t.hourly.every((h) => count(h?.trips) && count(h.routes) && h.routes <= h.trips &&
      (h.routes === 0) === (h.trips === 0) && (t.count !== 0 || h.trips === 0))
  )
}
function nearest(n: number | null, sample: number, rows: { id: string; name: string; metres: number }[]) {
  return (
    count(sample) &&
    (sample === 0 ? n === null : n !== null && count(n) && n <= sample) &&
    Array.isArray(rows) &&
    rows.length === Math.min(n ?? 0, 10) &&
    rows.every(
      (row) => typeof row?.id === 'string' && typeof row.name === 'string' && count(row.metres) && row.metres <= 500,
    )
  )
}
function validDestinations(d: Analysis['sites'][number]['destinations']) {
  if (d === undefined) return true // Earlier GeoPulse releases omit this measurement.
  if (!d || !Array.isArray(d.areas) || !count(d.records) || !d.vintage || !d.source || d.method !== 'nearest_mapped_area') return false
  if (d.reason === 'partial_coverage' || d.reason === 'no_data') return d.count === null && d.areas.length === 0
  return d.reason === null && d.records > 0 && nearest(d.count,d.records,d.areas)
    && d.areas.every(a => Object.hasOwn(kinds,a.kind) && /^(way|relation)\/[0-9]+$/.test(a.id))
    && new Set(d.areas.map(a=>a.id)).size === d.areas.length
}

export function complete(report: Analysis, size: number) {
  return (
    report?.radius === 500 &&
    Number.isFinite(Date.parse(report.analysed_at)) &&
    Array.isArray(report.sites) &&
    report.sites.length === size &&
    report.sites.every(
      (s, i) =>
        s?.index === i + 1 &&
        validDestinations(s.destinations) &&
        s.destinations?.source === report.sites[0]?.destinations?.source &&
        count(s.population?.cells) &&
        (s.population.estimate === null ||
          (count(s.population.estimate) && s.population.reason === null && s.population.coverage_pct === 100)) &&
        nearest(s.transit?.count, s.transit?.records, s.transit?.stops) &&
        validHours(s.transit, report.analysed_at) &&
        s.transit.hourly?.length === report.sites[0]?.transit.hourly?.length &&
        (s.parking?.zones === null ||
          (Array.isArray(s.parking?.zones) &&
            s.parking.zones.length <= 1 &&
            s.parking.zones.every((z) => z === 'green' || z === 'blue'))) &&
        s.categories?.length === nearbyCategories.length &&
        nearbyCategories.every(({ id }, j) => {
          const c = s.categories[j]
          return c?.category === id && nearest(c.count, c.records, c.businesses)
        }),
    )
  )
}
// Only the ordered subset with coordinates crosses the spatial API boundary.
// Retain the original 1-based positions for table columns and the public CSV.
export function spatialRows(rows: SiteRow[]) {
  if (rows.length > 5 || rows.some(row => !visibleSite(row.data))) return []
  return rows.flatMap((row, i) => row.data.location.point ? [{ row, index: i + 1 }] : [])
}
export async function fetchAnalysis(rows: SiteRow[], signal: AbortSignal) {
  const subset = spatialRows(rows)
  const request = pinRequest(subset.map(item => item.row))
  if (!request) throw Error('Invalid site selection')
  const response = await http.post('/api/rental-offers', request, signal)
  if (!response.ok || response.headers.get('X-Market-View') !== request.view) throw Error('Site analysis unavailable')
  const report: Analysis = await response.json()
  if (!complete(report, subset.length)) throw Error('Incomplete analysis')
  return { ...report, sites: report.sites.map((site, i) => ({...site, index:subset[i]!.index})) }
}

function rentalKey(key: string) {
  const [offer_source, offer, ...extra] = key.split(':')
  if (offer_source && offer && !extra.length && portals.includes(offer_source) && /^[1-9]\d{0,18}$/.test(offer)) {
    return { offer_source, offer }
  }
}
export function rentalOptions(row: SiteRow) {
  if (!visibleSite(row.data)) return []
  return row.data.sources
    .filter((s) => s.kind === 'rent' && rentalKey(s.key))
    .map((s) => ({ value: s.key, label: s.label || s.key }))
}
type Benchmark = NonNullable<MarketPage['comparison']>
export type Rate = Benchmark | 'unlinked' | 'choose' | 'unavailable' | 'failed'

// Use one explicitly selected current rental per candidate. Keep missing or
// small district samples separate from the ad and from the private cost plan.
export async function fetchRates(keys: string[], signal: AbortSignal, fetchPage = fetchMarketPage): Promise<Rate[]> {
  const cache = new Map<string, Promise<MarketPage>>()
  const versions = new Set<string>()
  const rows = await Promise.all(
    keys.map(async (key): Promise<Rate> => {
      if (!key) return 'unlinked'
      if (key === 'choose') return 'choose'
      const rental = rentalKey(key)
      if (!rental) return 'unavailable'
      try {
        if (!cache.has(key)) {
          const params = new URLSearchParams({ ...rental, band: '20', limit: '1' })
          cache.set(key, fetchPage(false, 'comparables', params, signal))
        }
        const page = await cache.get(key)!
        const c = page.comparison
        if (
          c?.category !== 'Shop' ||
          (businessSelector && !page.offers.every((peer) => isCommercialOffer(peer, 'Shop'))) ||
          !Number.isFinite(c.rate) ||
          c.rate <= 0 ||
          !Number.isFinite(c.area) ||
          c.area <= 0 ||
          !count(c.sample)
        )
          return 'unavailable'
        if (page.version) versions.add(page.version)
        return { ...c, median: c.sample >= 10 ? c.median : null }
      } catch {
        return 'failed'
      }
    }),
  )
  // A concurrent portal refresh can change the benchmark mid-comparison.
  return versions.size > 1 ? rows.map((r) => (typeof r === 'string' ? r : 'failed')) : rows
}
export const rateGaps = {
  unlinked: 'No linked rental',
  choose: 'Choose a rental',
  unavailable: 'No eligible shop rent',
  failed: 'Rates unavailable. Refresh to retry.',
}
export function vatLabel(vat: string) {
  return tr(vat === 'included' ? 'VAT included' : vat === 'excluded' ? 'VAT excluded' : 'VAT unknown')
}

// Static snapshot of the public measurements only. No private site documents
// reach this function. Protect spreadsheet readers from formula-like POI names.
export function comparisonCsv(report: Analysis, rates: Rate[], roles: Roles) {
  const output: (string | number | null)[][] = [
    [
      'analysed_at',
      'candidate',
      'metric',
      'role',
      'value',
      'unit',
      'sample',
      'source',
      'method',
      'from',
      'through',
      'coverage_pct',
      'unavailable_reason',
      'details',
    ],
  ]
  for (const site of report.sites) {
    const { index, population: p, parking: z, transit: t } = site
    const add = (...values: (string | number | null)[]) => output.push([report.analysed_at, index, ...values])
    for (const c of site.categories) {
      const role = roles[c.category] ?? 'context'
      add(
        c.category,
        role,
        c.count,
        'records',
        c.records,
        c.source,
        c.method + '_500m',
        c.oldest,
        c.latest,
        null,
        c.reason,
        null,
      )
      for (const b of c.businesses)
        add(
          c.category,
          role,
          b.metres,
          'm',
          null,
          c.source,
          'nearest_10_straight_line',
          null,
          b.seen,
          null,
          null,
          b.name,
        )
    }
    const d = site.destinations
    if(d){
      add('destination_areas','context',d.count,'mapped areas',d.records,d.source,d.method+'_500m',null,d.vintage,null,d.reason,
        '© OpenStreetMap contributors · https://www.openstreetmap.org/copyright · Partial mapping. Business status unverified.')
      for (const a of d.areas)
        add('destination_area','context',a.metres,'m',null,d.source,'nearest_10_areas',null,d.vintage,null,null,
          [a.kind,a.name,'https://www.openstreetmap.org/'+a.id].join(' · '))
    }
    add(
      'residents',
      null,
      p.estimate,
      'people',
      p.cells,
      p.source,
      p.method + '_500m',
      null,
      p.vintage,
      p.coverage_pct,
      p.reason,
      'Eurostat Census 2021, © EU 2026. Area weighted with uniform density.',
    )
    const gtfsCredit = 'ЦГМ / Столична община GTFS · https://www.sofia.bg/en/transport-data'
    add(
      'transit',
      null,
      t.count,
      'platforms',
      t.records,
      t.source,
      t.method + '_500m',
      t.feed_start,
      t.feed_end,
      null,
      t.reason,
      (t.service_date ? 'Scheduled surface service ' + t.service_date : 'Service unverified.') +
        ' · ' + gtfsCredit + ' · https://urbandata.sofia.bg/dataset/gtfs-static',
    )
    for (const [hour, counts] of (t.hourly ?? []).entries()) {
      for (const unit of ['trips', 'routes'] as const) {
        add(
          'surface_service',
          null,
          counts[unit],
          unit,
          t.count,
          t.source,
          'distinct_scheduled_pickups_500m',
          t.service_date,
          t.service_date,
          null,
          null,
          hourLabel(hour) + ' Sofia · ' + gtfsCredit,
        )
      }
    }
    for (const stop of t.stops)
      add(
        'transit',
        null,
        stop.metres,
        'm',
        null,
        t.source,
        'nearest_10_straight_line',
        null,
        null,
        null,
        null,
        stop.name,
      )
    add(
      'parking',
      null,
      z.zones ? (z.zones[0] ?? 'no_match') : null,
      'zone',
      z.records ?? null,
      z.source,
      z.method,
      null,
      z.vintage,
      null,
      z.reason,
      'Current parking polygons. Check posted restrictions.',
    )
    const r = rates[index - 1]
    if (!r || typeof r === 'string') {
      add(
        'district_rent',
        null,
        null,
        'EUR/m²/month',
        null,
        'monitor',
        'district_median',
        null,
        null,
        null,
        r ?? 'unavailable',
        null,
      )
    } else {
      const terms = [r.district, r.area + ' m²', 'VAT ' + r.vat].join(' · ')
      add('shop_ask', null, r.rate, 'EUR/m²/month', 1, 'monitor', 'linked_rental', null, null, null, null, terms)
      add(
        'district_rent',
        null,
        r.median,
        'EUR/m²/month',
        r.sample,
        'monitor',
        'district_median_20pct_area_same_vat',
        r.oldest ?? null,
        r.latest,
        null,
        r.median === null ? 'insufficient_sample' : null,
        terms,
      )
    }
  }
  return output
    .map((row) =>
      row
        .map((value) => {
          let v = String(value ?? '')
          if (/^\s*[=+@-]/.test(v)) v = "'" + v
          return '"' + v.replaceAll('"', '""') + '"'
        })
        .join(','),
    )
    .join('\r\n')
}

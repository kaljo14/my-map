import { businessSelector } from '@/businessSelector'
import { commercialTypesParam, isCommercialEvent, isCommercialOffer } from '@/composables/commercialListings'
import { tr, regionalLocale } from '@/language'
import { districtKey, type Vertex } from './districts'
import { commercialLabels } from './commercialLabels'
export { inside, type Vertex } from './districts'
import { checkPortalListings } from './portalPins'
import http from './httpClient'
import { category, listingMatches, mapOffer, rentLabel, ListingsRequestError, type AddressOffer, type Portal } from './adresLocations'

export type Snapshot = Record<string, string | number | boolean | null>
export interface Event {
  id: string
  source: Portal
  offer_id: number
  at: string
  kind: 'new' | 'price_changed' | 'terms_changed' | 'withdrawn' | 'relisted'
  before: Snapshot | null
  after: Snapshot | null
}
export interface Scan {
  source: Portal
  at: string
  status: string
  total: number | null
  unplaced: number | null
  baseline?: boolean
}
export interface Market {
  scans: Scan[]
  events: Event[]
  offers: AddressOffer[]
  archive: AddressOffer[]
  clocks: Partial<Record<Portal, string | null>>
  scan_status: Partial<Record<Portal, string>>
  scan_progress?: Partial<Record<Portal, { phase: string; done: number; expected: number }>>
}
export async function fetchMarket(sale: boolean, signal: AbortSignal): Promise<Market> {
  const endpoint = sale ? 'sale' : 'rental'
  const cadastre = !sale && import.meta.env.VITE_CADASTRE_ENABLED === '1' ? '&cadastre=1' : ''
  const response = await http.get('/api/' + endpoint + '-offers?activity=1' + cadastre, signal)
  if (!response.ok) throw Error('Could not load market')
  const data = checkPortalListings(await response.json())
  if (!Array.isArray(data.events)) throw Error('Missing activity')
  return { ...data, scans: data.scans ?? [], scan_status: data.scan_status ?? {} }
}

export const key = (o: Pick<AddressOffer, 'source' | 'offer_id'>) => o.source + ':' + o.offer_id
export function priceMovement(e: Event) {
  const a = e.before,
    b = e.after
  if (
    e.kind !== 'price_changed' ||
    !a ||
    !b ||
    !!a.price_from !== !!b.price_from ||
    a.vat !== b.vat ||
    a.currency !== b.currency ||
    a.period !== b.period ||
    a.transaction !== b.transaction ||
    a.property_type !== b.property_type ||
    (a.floor != null && b.floor != null && Number(a.floor) !== Number(b.floor)) ||
    !positiveAmount(a.area_sqm) ||
    Number(a.area_sqm) !== Number(b.area_sqm) ||
    a.area_max_sqm != null ||
    b.area_max_sqm != null
  )
    return null
  const currency = a.currency ?? 'EUR'
  if (currency !== 'EUR' && currency !== 'USD') return null
  const field = currency === 'USD' ? 'price_usd' : 'price_eur'
  const previous = positiveAmount(a[field])
  const current = positiveAmount(b[field])
  if (!previous || !current || previous === current) return null
  const amount = Math.round((current - previous) * 100) / 100
  return { currency, amount, percent: ((current - previous) / previous) * 100 }
}
function positiveAmount(value: Snapshot[string] | undefined) {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  const amount = Number(value)
  return Number.isFinite(amount) && amount > 0 ? amount : null
}
export function snapshotPrice(v: Snapshot | null, sale: boolean, fallback = tr('On request')) {
  if (v?.price_usd != null) return rentLabel({ price_usd: Number(v.price_usd) }, sale)
  return v?.price_eur == null
    ? fallback
    : rentLabel({ price_eur: Number(v.price_eur), price_from: !!v.price_from }, sale)
}
export function changeLabel(e: Event) {
  const change = priceMovement(e)
  if (!change) return ''
  const sign = change.amount > 0 ? '+' : '−'
  const symbol = change.currency === 'USD' ? '$' : '€'
  return sign + symbol + Math.abs(change.amount).toLocaleString(regionalLocale.value) +
    ' · ' + sign + Math.abs(change.percent).toFixed(1) + '%'
}

export const movement = (e: Event) => priceMovement(e)?.percent ?? null
export function eventType(e: Event) {
  const percent = movement(e)
  return percent ? (percent < 0 ? 'cut' : 'increase') : e.kind
}
export const labels = {
  new: 'First seen',
  cut: 'Price cut',
  increase: 'Price rise',
  price_changed: 'Price updated',
  terms_changed: 'Details changed',
  withdrawn: 'Withdrawn',
  relisted: 'Relisted',
}
export function changes(e: Event) {
  const a = e.before,
    b = e.after
  if (!a || !b) return []
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((k) => a[k] !== b[k] && (e.kind === 'price_changed') === (k === 'price_eur' || k === 'price_usd'))
    .map((k) => k.replace(/_/g, ' ') + ' · ' + (a[k] ?? '—') + ' → ' + (b[k] ?? '—'))
}

const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Sofia' })
export const localDay = (at: number) => day.format(at)
export function inPeriod(at: string, period: string, now: number, start: string, end: string) {
  const time = Date.parse(at)
  if (period === 'today') return localDay(time) === localDay(now)
  if (period === 'custom') return localDay(time) >= start && localDay(time) <= end
  if (period === 'all') return true
  return time > now - Number(period) * 86400000
}

export const defaults = () => ({
  polygon: [] as Vertex[],
  query: '',
  source: '',
  type: '',
  location: '',
  max: '',
  min: '',
  district: '',
  rate: '',
  min_price: '',
  max_area: '',
  min_rate: '',
  vat: '',
})
export type Filters = ReturnType<typeof defaults>

// Drawn search areas use ST_Covers on the server. Include their exact
// edges without expanding a district or changing the portal pin policy.
function searchCovers(point: Vertex, ring: Vertex[]) {
  if (ring.length < 3) return false
  const [x, y] = point
  let within = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j]!, [bx, by] = ring[i]!
    if (y < Math.min(ay, by) || y > Math.max(ay, by)) continue
    // Keep the server's input edge order and double cross product.
    // Dividing to find the crossing longitude can round onto the edge.
    const side = (bx - ax) * (y - ay) - (by - ay) * (x - ax)
    if (side === 0 && x >= Math.min(ax, bx) && x <= Math.max(ax, bx)) return true
    if ((ay > y) !== (by > y) && (side > 0) === (by > ay)) within = !within
  }
  return within
}

export function matches(o: AddressOffer, f: Filters) {
  // Match the coordinates used to page and cluster commercial results.
  // A separate reviewer-selected building can still open on the map,
  // but must never move a card out of its server-side location filter.
  const searchPin = () => commercialLabels.has(category(o))
    ? o.lat != null && o.lng != null ? {lng: o.lng, lat: o.lat} : undefined
    : mapOffer(o)
  if (f.polygon?.length) {
    const pin = searchPin()
    if (!pin || !searchCovers([pin.lng, pin.lat], f.polygon)) return false
  }
  return (
    (!f.source || o.source === f.source) &&
    (!f.type || category(o) === category({ property_type: f.type })) &&
    (!f.district || districtKey(o.neighborhood ?? '') === districtKey(f.district)) &&
    (!f.max || (o.price_eur != null && o.price_eur <= Number(f.max))) &&
    (!f.min_price || (o.price_eur != null && o.price_eur >= Number(f.min_price))) &&
    (!f.max_area || (o.area_sqm != null && o.area_sqm <= Number(f.max_area))) &&
    (!f.min_rate || (o.price_per_sqm != null && o.price_per_sqm >= Number(f.min_rate))) &&
    (!f.vat || (o.vat || 'unknown') === f.vat) &&
    (!f.rate || (o.price_per_sqm != null && o.price_per_sqm <= Number(f.rate))) &&
    (!f.min || (o.area_max_sqm ?? o.area_sqm ?? 0) >= Number(f.min)) &&
    (!f.location || !!searchPin() === (f.location === 'mapped')) &&
    listingMatches(o, f.query)
  )
}

export type MarketView = 'summary' | 'activity' | 'inventory' | 'archive' | 'no-pin' | 'viewport' | 'analytics' | 'detail' | 'version' | 'watchlist' | 'facets' | 'neighborhood' | 'areas' | 'comparables'
export type MarketCursor = Record<string, string>
export interface MarketTrend {
  source: Portal
  first_day: string | null
  last_day: string | null
  first_at: string | null
  last_at: string | null
  gap: 'missing' | 'single' | 'sparse' | 'scope' | 'unsupported' | null
  missing_days: number | null
  districts: { district: string; sample: number; median_net: number; cuts: number; rises: number }[]
}
export interface RateSummary {
  n: number; low: number | null; median: number | null; high: number | null
}
export interface HistoricalRate extends RateSummary {
  day: string; source: Portal | 'all'; active: number | null
  gap: null | 'missing' | 'sparse' | 'scope' | 'unsupported'
  observed_at?: string | null
  reused?: number | null
}
function marketRequest(sale: boolean, query: URLSearchParams, signal: AbortSignal) {
  const path = '/api/' + (sale ? 'sale' : 'rental') + '-offers'
  return query.has('stars') || query.has('searches') || query.has('reviewed')
    ? http.post(path, Object.fromEntries(query), signal)
    : http.get(path + '?' + query, signal)
}

export async function fetchHistory(
  sale: boolean, params: URLSearchParams, signal: AbortSignal,
  options?: { firstDay?: string; beforeDay?: string; onPage?: () => void },
) {
  const query = new URLSearchParams(params)
  query.set('view', 'analytics-history')
  const source = query.get('source') || 'all'
  if (source === 'all') query.set('pool', '1')
  if (options?.beforeDay) query.set('before_day', options.beforeDay)
  const history: HistoricalRate[] = []
  for (;;) {
    // Busy periods can require hundreds of pages. Only time out a stalled page.
    signal.throwIfAborted()
    const pageSignal = AbortSignal.any([signal, AbortSignal.timeout(30000)])
    const response = await marketRequest(sale, query, pageSignal)
    if (!response.ok || response.headers.get('X-Market-View') !== 'analytics-history') {
      throw new ListingsRequestError(response.status)
    }
    const result = await response.json() as { history: HistoricalRate[]; next_day: string | null }
    pageSignal.throwIfAborted()
    // Older APIs return one row per portal. Never display the last one as a pooled total.
    if (result.history.some(row => row.source !== source)) throw Error('Unexpected history source')
    const cursor = query.get('before_day')
    if (cursor && result.next_day && result.next_day >= cursor) throw Error('Invalid history cursor')
    history.push(...result.history)
    options?.onPage?.()
    if (!result.next_day || (options?.firstDay && result.next_day <= options.firstDay)) return history
    query.set('before_day', result.next_day)
  }
}
export interface MarketPage extends Market {
  portal_coverage?: { portal: Portal; active: number; pinned: number; reviewed: number }[]
  listing_coverage?: { scraped: number; active: number; pinned: number }
  trends?: MarketTrend[]
  comparison?: {
    district: string; category: string; area: number; vat: string; rate: number
    sample: number; median: number | null; latest: string | null
    oldest?: string | null; portal_count?: number
    p25?: number | null; p75?: number | null; delta_pct?: number | null
    median_monthly_eur?: number | null; monthly_delta_eur?: number | null
    city_sample?: number; city_median?: number | null
  } | null
  observed_at?: string | null
  version?: string
  next_event?: MarketCursor
  next_offer?: MarketCursor
  counts?: Record<string, number>
  active?: number
  unplaced?: number
  benchmarks?: {category: string; terms:string; n:number; portals:number; latest:string; city_n:number;
    median:number|null; low:number|null; high:number|null; city_median:number|null}[]
  areas?: { neighborhood: string; count: number }[]
  total?: number
  types?: string[]
  covered?: boolean
  baseline_only?: boolean
  districts?: { name: string; count: number; unpinned?: number; n: number; median: number | null
    total_median?: number | null; span?: number | null; cuts?: number; new_count?: number; withdrawn?: number }[]
  pricing?: { low: number | null; high: number | null; span: number | null; priced: number; offers: number
    median?: number | null; p10?: number | null; p90?: number | null; total_median?: number | null; total_n?: number }
  reduced_listings?: number | null
  reductions?: { portal: Portal; external_id: string; neighborhood: string; edits: number; largest: number }[]
  by_type?: (RateSummary & { category: string; count: number })[]
  duration?: number[]
  histogram?: { low: number; high: number; count: number }[]
  vat?: (RateSummary & { terms: string; count: number })[]
  lifecycle?: { active: number; missing: number; withdrawn: number }
  coverage?: { source: Portal; first_day: string | null; last_day: string | null; days: number; completed: number; failed: number }[]
  clusters?: { lng: number; lat: number; count: number }[]
  daily?: { day: string; label: string; count: number }[]
  scan_days?: { day: string; completed: number; portals: number; baselines: number }[]
  previous_daily?: MarketPage['daily']
  previous_scan_days?: MarketPage['scan_days']
}

// Summary cards describe at most eight events. Only the server aggregates
// represent the whole filtered inventory and change window.
export function marketSummary(page: Pick<MarketPage, 'active' | 'unplaced' | 'covered' | 'baseline_only' | 'counts'>) {
  const total = (n?: number) => n != null && Number.isSafeInteger(n) && n >= 0 ? n : null
  const active = total(page.active)
  const unplaced = total(page.unplaced)
  function count(id: string) {
    if (!page.covered || !page.counts) return null
    // A changed scope can still have explicit edits on the first scan.
    if (Object.hasOwn(page.counts, id)) return total(page.counts[id])
    return page.baseline_only ? null : 0
  }
  return {
    active,
    unplaced: active != null && unplaced != null && unplaced <= active ? unplaced : null,
    metrics: Object.entries(labels)
      .filter(([id]) => ['new', 'cut', 'increase', 'withdrawn', 'relisted'].includes(id))
      .map(([id, name]) => ({ id, name, count: count(id) })),
  }
}

// Grouping edits can change the sample without advancing a portal clock.
export function sameComparison(previous: MarketPage, next: MarketPage) {
  const a = previous.comparison, b = next.comparison
  return !!a && !!b && previous.version === next.version &&
    a.district === b.district && a.category === b.category && a.area === b.area &&
    a.vat === b.vat && a.rate === b.rate && a.sample === b.sample &&
    a.median === b.median && a.latest === b.latest && a.oldest === b.oldest &&
    a.p25 === b.p25 && a.p75 === b.p75 && a.portal_count === b.portal_count &&
    a.city_sample === b.city_sample && a.city_median === b.city_median &&
    a.median_monthly_eur === b.median_monthly_eur && a.monthly_delta_eur === b.monthly_delta_eur && a.delta_pct === b.delta_pct
}

export function priceRows(page?: MarketPage) {
  const offers = new Map(page?.offers.map(o => [key(o), o]))
  return page?.events.flatMap(event => {
    const offer = offers.get(key(event))
    return offer && event.kind === 'price_changed' ? [{ ...offer, event }] : []
  }) ?? []
}

export async function fetchMarketPage(
  sale: boolean, view: MarketView, params: URLSearchParams, signal: AbortSignal,
): Promise<MarketPage> {
  const query = new URLSearchParams(params)
  query.set('view', view)
  if (!sale && import.meta.env.VITE_CADASTRE_ENABLED === '1') query.set('cadastre', '1')
  const response = await marketRequest(sale, query, signal)
  if (!response.ok) throw new ListingsRequestError(response.status)
  if (response.headers.get('X-Market-View') !== view) throw Error('Could not load market page')
  const result = await response.json() as MarketPage
  // Detail, comparison and historical views validate their subject and peers
  // separately. Never let a mixed inventory page reach a business feed.
  if (businessSelector && ['inventory', 'watchlist', 'viewport', 'activity', 'summary', 'archive', 'no-pin'].includes(view)) {
    if ([...(result.offers ?? []), ...(result.archive ?? [])].some(o => !isCommercialOffer(o)))
      throw new Error('Unexpected non-commercial property')
    result.events = result.events?.filter(isCommercialEvent)
  }
  return {
    ...checkPortalListings({ ...result, offers: result.offers ?? [], archive: result.archive ?? [] }, sale && query.get('region') === 'oblast'),
    clocks: result.clocks ?? {}, scan_status: result.scan_status ?? {},
    scans: result.scans ?? [], events: result.events ?? [],
  }
}

// Keep the caller's signal reserved for cancellation. A deadline must surface
// as a retryable failure, even if a slow response arrives after the timeout.
export async function fetchMarketPageWithTimeout(
  sale: boolean, view: MarketView, params: URLSearchParams, signal: AbortSignal,
) {
  signal.throwIfAborted()
  const request = new AbortController()
  const cancel = () => request.abort()
  signal.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(cancel, view === 'analytics' ? 15_000 : 8_000)
  try {
    const result = await fetchMarketPage(sale, view, params, request.signal)
    request.signal.throwIfAborted()
    return result
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
  }
}

export function marketFilters(filters: Filters) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(filters)) {
    if (name === 'polygon') {
      if (filters.polygon.length >= 3) params.set(name, JSON.stringify(filters.polygon))
    } else if (value) {
      params.set(name, String(value))
    }
  }
  return params
}

export interface SearchFilters {
  filters: Filters
  districts?: string[]
}

export function searchDistricts({ filters, districts }: SearchFilters) {
  return districts?.length ? districts : filters.district ? [filters.district] : []
}

export function matchesSearch(o: AddressOffer, search: SearchFilters) {
  const districts = searchDistricts(search)
  return !districts.length ? matches(o, search.filters) :
    districts.some(district => matches(o, { ...search.filters, district }))
}

// The watchlist API ORs saved rules. Keep private brief metadata off the wire.
function savedRules(searches: SearchFilters[]) {
  return searches.flatMap(search => {
    const districts = searchDistricts(search)
    return districts.length ? districts.map(district => ({ ...search.filters, district })) : [search.filters]
  }).map(filters => {
    const { source, type, district, location, query, max, min, rate, polygon, min_price, max_area, min_rate, vat } = filters
    return { source, type, district, location, query, polygon, vat,
      min_price: min_price ? Number(min_price) : null, max_area: max_area ? Number(max_area) : null,
      min_rate: min_rate ? Number(min_rate) : null, max: max ? Number(max) : null,
      min: min ? Number(min) : null, rate: rate ? Number(rate) : null }
  })
}

export function searchesFit(searches: SearchFilters[]) {
  const rules = savedRules(searches)
  return rules.length <= 50 && new TextEncoder().encode(JSON.stringify(rules)).length <= 24000
}

export function watchFilters(params: URLSearchParams, stars: string[], searches: SearchFilters[]) {
  // A star and a saved rule are alternatives. Apply the commercial boundary
  // outside their union, including for broad briefs with no type selected.
  if (businessSelector) params.set('allowed_types', commercialTypesParam)
  params.set('stars', JSON.stringify(stars.slice(0, 500)))
  params.set('searches', JSON.stringify(savedRules(searches).slice(0, 50)))
}

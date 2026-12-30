import type { LocationQuery } from 'vue-router'
import { defaults, labels, localDay, marketFilters, type Filters, type Vertex } from './monitor'
import type { MapPick } from './mapResults'

export const portals = ['address', 'bgproperties', 'home2u', 'imoti', 'imot']
const offerPattern = new RegExp('^(' + portals.join('|') + '):[1-9][0-9]{0,18}$')
export function field(q: LocationQuery, name: string) {
  const value = q[name]
  return typeof value === 'string' ? value : ''
}
function point(p: unknown): p is Vertex {
  return (
    Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90
  )
}
export function readPoints(raw: string, min = 3, max = 200): Vertex[] {
  if (!raw || raw.length > 8192) return []
  try {
    const points = JSON.parse(raw)
    if (Array.isArray(points) && points.length >= min && points.length <= max && points.every(point)) return points
  } catch {
    /* Ignore incomplete links. */
  }
  return []
}
export function readPick(raw: string): MapPick | undefined {
  const [lng, lat, ...ids] = raw.split(',')
  const center = [Number(lng), Number(lat)]
  if (lng && lat && point(center) && ids.length && ids.every((id) => offerPattern.test(id)))
    return { center, ids: new Set(ids) }
}
export function writePick(pick?: MapPick) {
  return pick && [...pick.center, ...pick.ids].join(',')
}
export type PropertyMarket = 'rent' | 'sale' | 'houses'

export function readCityMarket(q: LocationQuery): 'sale' | 'rent' {
  const market = field(q, 'market')
  if (market === 'sale' || market === 'rent') return market
  // Older rental links left out the market. Keep their listing IDs in the rental inventory.
  return offerPattern.test(field(q, 'offer')) || readPick(field(q, 'pick')) ? 'rent' : 'sale'
}

function defaultListingMode(section: string) {
  if (section === 'inventory') return 'list'
  if (section === 'map') return 'split'
  return ''
}

function supportsHouses(section: string) {
  return ['overview', 'inventory', 'activity', 'watchlist', 'analytics'].includes(section)
}

// Scope every request, including requests independent of the current selection
// (portal clocks, settlement choices, individual ads and saved-search alerts).
export function monitorParams(market: PropertyMarket, filters?: Filters, houseArea?: string) {
  const params = filters ? marketFilters(filters) : new URLSearchParams()
  if (market === 'houses') {
    params.delete('district')
    params.delete('polygon')
    params.set('region', 'oblast')
    params.set('type', 'Houses')
    if (houseArea && houseArea !== 'all') params.set('settlement', houseArea)
  }
  return params
}

type Camera = { center: Vertex; zoom: number }
export function readMonitor(q: LocationQuery, now: number, section = 'overview') {
  const houseArea = supportsHouses(section) ? field(q, 'houses') : ''
  // The old catalogue appended houses to a city URL. Its filters and ad ID
  // belong to that city search, even if a regional ad has the same ID.
  if (houseArea && (field(q, 'market') !== 'sale' || q.type || q.district || q.polygon)) q = {}
  const get = (name: string) => field(q, name)
  const choice = (name: string, values: string[]) => (values.includes(get(name)) ? get(name) : '')
  const numeric = (name: string) =>
    /^\d+(\.\d+)?$/.test(get(name)) && Number.isFinite(+get(name)) ? get(name) : ''
  const date = (name: string, fallback: number) => {
    const day = get(name)
    return /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) ? day : localDay(fallback)
  }
  const filters: Filters = {
    ...defaults(),
    source: choice('source', portals),
    type: get('type'),
    district: get('district'),
    query: get('query'),
    location: choice('location', ['mapped', 'none']),
    polygon: readPoints(get('polygon')),
    min: numeric('min'),
    max: numeric('max'),
    rate: numeric('rate'),
    min_price: numeric('min_price'),
    max_area: numeric('max_area'),
    min_rate: numeric('min_rate'),
    vat: choice('vat', ['included', 'excluded', 'unknown']),
  }
  const center = [Number(get('lng')), Number(get('lat'))]
  const zoom = Number(get('zoom'))
  const camera: Camera | undefined =
    get('lng') && get('lat') && get('zoom') && point(center) && zoom >= 0 && zoom <= 24
      ? { center, zoom }
      : undefined
  const market: PropertyMarket = houseArea ? 'houses' : readCityMarket(q)
  const selected = offerPattern.test(get('offer')) ? get('offer') : ''
  return {
    filters,
    market,
    houseArea,
    period: choice('period', ['today', '7', '30', '90', '180', '365', 'custom', 'all']) || '1',
    start: date('start', now - 7 * 86400000),
    end: date('end', now),
    inventory: get('show') !== 'changes',
    kind: choice('kind', Object.keys(labels)),
    percent: numeric('percent'),
    watched: get('watched') === '1',
    unread: get('unread') === '1',
    selected,
    event: selected ? get('event') : '',
    // Older shared links used "map" for a map without the results pane.
    mode: get('mode') === 'map' ? 'split' :
      choice('mode', ['list', 'split']) || defaultListingMode(section),
    neighborhood: houseArea ? '' : get('neighborhood'),
    picked: houseArea ? undefined : readPick(get('pick')),
    camera,
  }
}

type ActivityPeriod = Pick<ReturnType<typeof readMonitor>, 'period' | 'start' | 'end'>

function marketQuery(s: ActivityPeriod & { market: PropertyMarket; houseArea?: string }, section: string) {
  const q: Record<string, string> = { market: s.market === 'rent' ? 'rent' : 'sale' }
  if (s.market === 'houses' && supportsHouses(section)) {
    q.houses = s.houseArea || 'all'
  }
  if (s.period !== '1' || section === 'analytics') q.period = s.period
  if (s.period === 'custom') Object.assign(q, { start: s.start, end: s.end })
  return q
}

type MarketSwitch = ActivityPeriod & Partial<Pick<ReturnType<typeof readMonitor>, 'kind' | 'percent' | 'inventory' | 'mode'>>

export function marketDestination(market: PropertyMarket, section: string, state: MarketSwitch) {
  const page = market === 'houses' && !supportsHouses(section) ? 'inventory' : section
  const { period, start, end, kind, percent, inventory } = state
  const query = marketQuery({ market, period, start, end }, page)
  if (section === 'inventory' && state.mode === 'split')
    query.mode = 'split'
  // Carry the change being compared, leaving property and watch filters in their own market.
  if (section === 'activity' || (section === 'inventory' && inventory === false)) {
    if (section === 'inventory') query.show = 'changes'
    if (kind) query.kind = kind
    if (percent) query.percent = String(percent)
  }
  return {
    path: page === 'overview' ? '/monitor' : '/monitor/' + page,
    query,
  }
}

export function monitorQuery(s: ReturnType<typeof readMonitor>, section: string): Record<string, string> {
  const q = marketQuery(s, section)
  if (s.market === 'houses' && !supportsHouses(section)) return q
  for (const name of Object.keys(defaults()) as (keyof Filters)[]) {
    if (s.market === 'houses' && ['type', 'district', 'polygon'].includes(name)) continue
    const value = s.filters[name]
    if (name === 'polygon') {
      if (s.filters.polygon?.length) q.polygon = JSON.stringify(s.filters.polygon)
    } else if (value !== '' && value != null) q[name] = String(value)
  }
  if (section === 'map' || section === 'inventory') {
    if (!s.inventory) q.show = 'changes'
  }
  if (['activity', 'map', 'inventory'].includes(section)) {
    if (s.kind) q.kind = s.kind
    if (s.percent !== '') q.percent = String(s.percent)
    if (s.unread) q.unread = '1'
    if (s.watched) q.watched = '1'
  }
  if (s.selected) {
    q.offer = s.selected
    if (s.event) q.event = s.event
  }
  if (section === 'map' || (section === 'inventory' && s.mode === 'split')) {
    if (s.mode && s.mode !== defaultListingMode(section)) q.mode = s.mode
    if (s.market !== 'houses' && s.neighborhood) q.neighborhood = s.neighborhood
    if (s.market !== 'houses' && s.picked) q.pick = writePick(s.picked)!
    if (s.camera) {
      const {
        center: [lng, lat],
        zoom,
      } = s.camera
      Object.assign(q, {
        lat: String(+lat.toFixed(6)),
        lng: String(+lng.toFixed(6)),
        zoom: String(+zoom.toFixed(4)),
      })
    }
  }
  return q
}

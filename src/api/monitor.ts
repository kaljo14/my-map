import { inside, type Vertex } from './districts'
export { inside, type Vertex } from './districts'
import { checkPortalListings } from './portalPins'
import http from './httpClient'
import { category, mapOffer, type AddressOffer, type Portal } from './adresLocations'

export type Snapshot = Record<string, string | number | boolean | null>
export interface Event {
  id: string
  source: Portal
  offer_id: number
  at: string
  kind: 'new' | 'price_changed' | 'terms_changed' | 'withdrawn' | 'relisted'
  before: Snapshot | null
  after: Snapshot | null
  baseline?: boolean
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
  revision?: string
  events: Event[]
  offers: AddressOffer[]
  archive: AddressOffer[]
  clocks: Partial<Record<Portal, string | null>>
  scan_status: Partial<Record<Portal, string>>
}
export async function saleRevisionMatches(revision: string, signal: AbortSignal) {
  try {
    const response = await http.get('/api/sale-offers?status=1', signal)
    if (!response.ok || response.headers.get('X-Market-Revision') !== '1') {
      await response.body?.cancel()
      return false
    }
    const status = await response.json()
    return status.revision === revision
  } catch (error) {
    if (signal.aborted) throw error
    return false
  }
}

export async function fetchMarket(sale: boolean, signal: AbortSignal): Promise<Market> {
  const endpoint = sale ? 'sale' : 'rental'
  const cadastre = !sale && import.meta.env.VITE_CADASTRE_ENABLED === '1' ? '&cadastre=1' : ''
  const response = await http.get('/api/' + endpoint + '-offers?activity=1&baseline=exclude' + cadastre, signal)
  if (!response.ok) throw Error('Could not load market')
  const data = checkPortalListings(await response.json())
  if (!Array.isArray(data.events)) throw Error('Missing activity')
  return {
    ...data,
    events: data.events.filter((event: Event) => !(event.kind === 'new' && event.baseline)),
    scans: data.scans ?? [],
    scan_status: data.scan_status ?? {},
  }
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
  return { currency, amount, percent: (amount / previous) * 100 }
}
function positiveAmount(value: Snapshot[string] | undefined) {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  const amount = Number(value)
  return Number.isFinite(amount) && amount > 0 ? amount : null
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

export function dailyMovement(events: Event[], scans: Scan[]) {
  const days = new Map<string, {
    day: string
    sources: Set<Portal>
    completed: number
    baselines: number
    new: number
    withdrawn: number
    cut: number
    increase: number
  }>()
  function row(at: string) {
    const date = localDay(Date.parse(at))
    const entry = days.get(date) ?? {
      day: date, sources: new Set<Portal>(), completed: 0, baselines: 0,
      new: 0, withdrawn: 0, cut: 0, increase: 0,
    }
    days.set(date, entry)
    return entry
  }
  for (const scan of scans) {
    const entry = row(scan.at)
    if (scan.status !== 'complete') continue
    entry.sources.add(scan.source)
    entry.completed++
    if (scan.baseline) entry.baselines++
  }
  for (const event of events) {
    const type = eventType(event)
    if (type !== 'new' && type !== 'withdrawn' && type !== 'cut' && type !== 'increase') continue
    if (type === 'new' && event.baseline) continue
    row(event.at)[type]++
  }
  return [...days.values()].sort((a, b) => b.day.localeCompare(a.day))
}
export function inPeriod(at: string, period: string, now: number, last: number, start: string, end: string) {
  const time = Date.parse(at)
  if (period === 'today') return localDay(time) === localDay(now)
  if (period === 'custom') return localDay(time) >= start && localDay(time) <= end
  if (period === 'all') return true
  return time > (period === 'visit' && last ? last : now - Number(period === 'visit' ? 1 : period) * 86400000)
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
})
export type Filters = ReturnType<typeof defaults>
export function matches(o: AddressOffer, f: Filters) {
  if (f.polygon?.length) {
    const pin = mapOffer(o)
    if (!pin || !inside([pin.lng, pin.lat], f.polygon)) return false
  }
  return (
    (!f.source || o.source === f.source) &&
    (!f.type || category(o) === f.type) &&
    (!f.district || o.neighborhood === f.district) &&
    (!f.max || (o.price_eur != null && o.price_eur <= Number(f.max))) &&
    (!f.rate || (o.price_per_sqm != null && o.price_per_sqm <= Number(f.rate))) &&
    (!f.min || (o.area_max_sqm ?? o.area_sqm ?? 0) >= Number(f.min)) &&
    (!f.location || !!mapOffer(o) === (f.location === 'mapped')) &&
    [category(o), o.property_type, o.neighborhood, o.offer_id, o.address_text]
      .join(' ')
      .toLowerCase()
      .includes(f.query.trim().toLowerCase())
  )
}

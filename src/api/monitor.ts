import http from './httpClient'
import { category, mapOffer, type AddressOffer, type Portal } from './adresLocations'

type Snapshot = Record<string, string | number | boolean | null>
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
}
export interface Market {
  scans: Scan[]
  events: Event[]
  offers: AddressOffer[]
  archive: AddressOffer[]
  clocks: Partial<Record<Portal, string | null>>
  scan_status: Partial<Record<Portal, string>>
}
export async function fetchMarket(sale: boolean, signal: AbortSignal): Promise<Market> {
  const endpoint = sale ? 'sale' : 'rental'
  const cadastre = !sale && import.meta.env.VITE_CADASTRE_ENABLED === '1' ? '&cadastre=1' : ''
  const response = await http.get('/api/' + endpoint + '-offers?activity=1' + cadastre, signal)
  if (!response.ok) throw Error('Could not load market')
  const data = await response.json()
  if (!Array.isArray(data.events)) throw Error('Missing activity')
  return { ...data, scans: data.scans ?? [], scan_status: data.scan_status ?? {} }
}

export const key = (o: Pick<AddressOffer, 'source' | 'offer_id'>) => o.source + ':' + o.offer_id
export function movement(e: Event) {
  const a = e.before,
    b = e.after
  if (
    e.kind !== 'price_changed' ||
    !a ||
    !b ||
    !Number(a.price_eur) ||
    !Number(b.price_eur) ||
    !!a.price_from !== !!b.price_from ||
    a.vat !== b.vat ||
    a.currency !== b.currency ||
    a.period !== b.period
  )
    return null
  return (Number(b.price_eur) / Number(a.price_eur) - 1) * 100
}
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
    .filter((k) => a[k] !== b[k] && (e.kind === 'price_changed' ? k === 'price_eur' : k !== 'price_eur'))
    .map((k) => k.replace(/_/g, ' ') + ' · ' + (a[k] ?? '—') + ' → ' + (b[k] ?? '—'))
}

const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Sofia' })
export const localDay = (at: number) => day.format(at)
export function inPeriod(at: string, period: string, now: number, last: number, start: string, end: string) {
  const time = Date.parse(at)
  if (period === 'today') return localDay(time) === localDay(now)
  if (period === 'custom') return localDay(time) >= start && localDay(time) <= end
  if (period === 'all') return true
  return time > (period === 'visit' && last ? last : now - Number(period === 'visit' ? 1 : period) * 86400000)
}

export type Vertex = [number, number]
export function inside([x, y]: Vertex, polygon: Vertex[]) {
  let contained = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i]!,
      [bx, by] = polygon[j]!
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) contained = !contained
  }
  return contained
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

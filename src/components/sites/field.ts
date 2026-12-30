import type { Location } from '@/composables/buildingPicker'
import { localDay } from '@/api/monitor'
import { inSofia } from '../monitor/shopSite'
import type { Evidence, SiteDocument } from './site'

export interface Count extends Location {
  date: string
  time: string
  minutes: number
  passers: number
  weather: 'dry' | 'wet' | 'snow' | 'unknown'
  direction: 'both' | 'one'
  visibility: 'clear' | 'limited' | 'unknown'
  queue: 'yes' | 'no' | 'unknown'
  event: string
  note: string
}
export interface Approach extends Location {
  name: string
  fromLat: number
  fromLng: number
  walked: string
  note: string
}
export interface Notice {
  name: string
  mode: 'walk' | 'transit' | 'road' | 'delivery'
  from: string
  to: string
  source: string
  checked: string
}
export interface FieldData {
  fitout: string
  opening: string
  counts: Count[]
  approaches: Approach[]
  notices: Notice[]
}

export const modeLabels = {
  walk: ['Pedestrians', 'Пешеходци'],
  transit: ['Public transport', 'Градски транспорт'],
  road: ['Road traffic', 'Автомобили'],
  delivery: ['Deliveries', 'Доставки'],
} as const
export const weatherLabels = {
  dry: ['Dry', 'Сухо'],
  wet: ['Rain or wet', 'Дъжд или мокро'],
  snow: ['Snow', 'Сняг'],
  unknown: ['Unknown', 'Неизвестно'],
} as const
export const visibilityLabels = {
  clear: ['Clearly visible', 'Добра видимост'],
  limited: ['Obstructed', 'Ограничена видимост'],
  unknown: ['Unknown', 'Неизвестно'],
} as const
export const queueLabels = {
  yes: ['Space for a queue', 'Място за опашка'],
  no: ['No queue space', 'Без място за опашка'],
  unknown: ['Unknown', 'Неизвестно'],
} as const
export const publicNotices = [
  { url: 'https://www.sofia.bg/repairs-and-traffic-changes', label: ['Sofia roadworks', 'Ремонти в София'] },
  { url: 'https://www.sofiatraffic.bg/bg/public-transport', label: ['Transit changes', 'Промени в транспорта'] },
] as const

export function emptyField(): FieldData {
  return { fitout: '', opening: '', counts: [], approaches: [], notices: [] }
}
export function confirmed(location: Evidence): Location | undefined {
  if (location.evidence === 'candidate' || !location.source.trim() || !location.reviewer.trim() || !day(location.date))
    return
  const p = location.point
  if (p && inSofia(p)) return { lat: p.lat, lng: p.lng }
}
export function sameDoor(p: Location, q?: Location) {
  return !!q && p.lat === q.lat && p.lng === q.lng
}
function line(s: unknown, length = 300): s is string {
  return typeof s === 'string' && s.length <= length
}
function name(s: unknown) {
  return line(s, 120) && !!s.trim()
}
function day(d: string) {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false
  const value = new Date(d + 'T00:00:00Z')
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === d
}
function optionalDay(d: string) {
  return d === '' || day(d)
}
function exactKeys(v: unknown, keys: string) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const names = keys.split(' ')
  return Object.keys(v).length === names.length && names.every((k) => Object.hasOwn(v, k))
}

export function validField(value: unknown): boolean {
  const f = value as FieldData
  const today = localDay(Date.now())
  return (
    exactKeys(f, 'fitout opening counts approaches notices') &&
    optionalDay(f.fitout) &&
    optionalDay(f.opening) &&
    (!f.fitout || !f.opening || f.fitout <= f.opening) &&
    Array.isArray(f.counts) &&
    f.counts.length <= 20 &&
    f.counts.every(
      (c) =>
        exactKeys(c, 'lat lng date time minutes passers weather direction visibility queue event note') &&
        inSofia(c) &&
        day(c.date) &&
        c.date <= today &&
        typeof c.time === 'string' &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(c.time) &&
        Number.isInteger(c.minutes) &&
        c.minutes >= 1 &&
        c.minutes <= 180 &&
        Number.isInteger(c.passers) &&
        c.passers >= 0 &&
        c.passers <= 99999 &&
        typeof c.weather === 'string' &&
        Object.hasOwn(weatherLabels, c.weather) &&
        (c.direction === 'both' || c.direction === 'one') &&
        typeof c.visibility === 'string' &&
        Object.hasOwn(visibilityLabels, c.visibility) &&
        typeof c.queue === 'string' &&
        Object.hasOwn(queueLabels, c.queue) &&
        line(c.event, 120) &&
        line(c.note),
    ) &&
    Array.isArray(f.approaches) &&
    f.approaches.length <= 5 &&
    f.approaches.every(
      (a) =>
        exactKeys(a, 'lat lng name fromLat fromLng walked note') &&
        inSofia(a) &&
        inSofia({ lat: a.fromLat, lng: a.fromLng }) &&
        name(a.name) &&
        optionalDay(a.walked) &&
        a.walked <= today &&
        line(a.note),
    ) &&
    Array.isArray(f.notices) &&
    f.notices.length <= 10 &&
    f.notices.every(
      (n) =>
        exactKeys(n, 'name mode from to source checked') &&
        name(n.name) &&
        typeof n.mode === 'string' &&
        Object.hasOwn(modeLabels, n.mode) &&
        day(n.from) &&
        day(n.to) &&
        n.from <= n.to &&
        line(n.source) &&
        optionalDay(n.checked) &&
        n.checked <= today,
    )
  )
}

function plusDays(d: string, n: number) {
  const date = new Date(d + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}

export function overlaps(notice: Notice, from: string, to = from) {
  return !!from && !!to && notice.to >= from && notice.from <= to
}

// Calendar days in Sofia, inclusive. No implied spillover from roads to sidewalks.
export function conflicts(n: Notice, f: FieldData, visitDates: string[] = []) {
  const opening = day(f.opening) && overlaps(n, f.opening, plusDays(f.opening, 6))
  const fitout = day(f.fitout) && overlaps(n, f.fitout, day(f.opening) ? f.opening : f.fitout)
  const visits = new Set(visitDates.filter((date) => overlaps(n, date)))
  return { opening, fitout, visits: [...visits], active: opening || fitout || !!visits.size }
}

export function currentCounts(d: SiteDocument) {
  const door = confirmed(d.location)
  return (d.field?.counts ?? []).filter((count) => sameDoor(count, door))
}
export function currentApproaches(d: SiteDocument) {
  const door = confirmed(d.location)
  return (d.field?.approaches ?? []).filter((a) => sameDoor(a, door))
}
export function observationDays(d: SiteDocument) {
  return [
    ...currentCounts(d).map((c) => c.date),
    ...currentApproaches(d).map((a) => a.walked),
    ...d.visits.map((v) => v.date),
    d.due,
  ].filter(Boolean)
}

// Do not infer the travel direction from the two unrelated street geometries.
// Keep partial counts for review, but compare both directions only.
export function comparable(c: Count, notices: Notice[] = []) {
  if (c.direction !== 'both' || c.weather === 'unknown' || c.event.trim()) return false
  const [h, m] = c.time.split(':').map(Number)
  const until = h! * 60 + m! + c.minutes > 1440 ? plusDays(c.date, 1) : c.date
  return !notices.some((n) => overlaps(n, c.date, until))
}
export function matchedWindows(sites: SiteDocument[]) {
  const windows = new Map<string, Count[][]>()
  sites.forEach((site, index) => {
    const seen = new Set<string>()
    for (const c of currentCounts(site)) {
      if (!comparable(c, site.field?.notices)) continue
      const key = [new Date(c.date + 'T00:00:00Z').getUTCDay(), c.time, c.minutes, c.weather].join('-')
      // Duplicate entries in the same slot cannot provide a repeat observation.
      const id = c.date + '-' + key
      if (seen.has(id)) continue
      seen.add(id)
      const group = windows.get(key) ?? sites.map(() => [] as Count[])
      group[index]!.push(c)
      windows.set(key, group)
    }
  })
  return [...windows.values()]
    .filter((group) => group.filter((xs) => xs.length).length >= 2)
    .sort((a, b) => b.filter((xs) => xs.length).length - a.filter((xs) => xs.length).length)
}

export function fieldAlertCount(field: FieldData | undefined): number {
  return field?.notices.filter((n) => conflicts(n, field).active).length ?? 0
}

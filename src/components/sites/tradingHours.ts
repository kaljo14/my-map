import OpeningHours from 'opening_hours'
export { tradingDefaults } from './tradingSelection'
import type { Label } from '@/composables/intelligence'

export const tradingCategories = [
  'cafe',
  'bakery',
  'convenience',
  'supermarket',
  'salon',
  'gym',
  'restaurant',
  'fast_food',
  'pharmacy',
  'clothes',
  'school',
  'subway',
] as const
export type TradingCategory = (typeof tradingCategories)[number]
export const tradingLabels: Record<TradingCategory, Label> = {
  cafe: ['Cafés', 'Кафенета'],
  bakery: ['Bakeries', 'Пекарни'],
  convenience: ['Convenience stores', 'Квартални магазини'],
  supermarket: ['Supermarkets', 'Супермаркети'],
  salon: ['Hair salons', 'Фризьорски салони'],
  gym: ['Fitness centres', 'Фитнес зали'],
  restaurant: ['Restaurants', 'Ресторанти'],
  fast_food: ['Fast food', 'Бързо хранене'],
  pharmacy: ['Pharmacies', 'Аптеки'],
  clothes: ['Clothing stores', 'Магазини за дрехи'],
  school: ['Schools', 'Училища'],
  subway: ['Metro entrances', 'Входове на метрото'],
}
export const tradingRoles = ['direct', 'substitute', 'anchor', 'both', 'ignore'] as const
export type TradingRole = (typeof tradingRoles)[number]
export type TradingState = 'open' | 'closed' | 'unknown'
export type TradingRadius = 150 | 500
type Point = { lat: number; lng: number }
export interface TradingPlace extends Point {
  id: number
  name: string
  category: TradingCategory
  hours: string
}
export interface TradingSelection {
  date: string
  time: string
  roles: Partial<Record<TradingCategory, TradingRole>>
  overrides: Record<number, TradingRole>
}
export function tradingRole(place: TradingPlace, selection: TradingSelection): TradingRole {
  return selection.overrides[place.id] ?? selection.roles[place.category] ?? 'ignore'
}

export const tradingUrl = '/intelligence/trading-hours-20261226.json'
export const tradingDate = '2026-12-26'
const bounds = [23.14, 42.557, 23.525, 42.825] as const
const [west, south, east, north] = bounds
export function decodeTradingPlaces(data: unknown): TradingPlace[] {
  const body = data as {
    date?: string
    bounds?: number[]
    rows?: unknown[]
  } | null
  if (
    body?.date !== tradingDate ||
    JSON.stringify(body.bounds) !== JSON.stringify(bounds) ||
    !Array.isArray(body.rows) ||
    body.rows.length !== 8141
  )
    throw new Error('Unexpected trading hours snapshot')
  const seen = new Set<number>()
  return body.rows.map((row) => {
    if (!Array.isArray(row) || row.length !== 6) throw new Error('Invalid place record')
    const [id, lng, lat, category, name, hours] = row
    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      seen.has(id) ||
      !Number.isFinite(lng) ||
      lng < west ||
      lng > east ||
      !Number.isFinite(lat) ||
      lat < south ||
      lat > north ||
      !tradingCategories.includes(category) ||
      typeof name !== 'string' ||
      typeof hours !== 'string'
    )
      throw new Error('Invalid place fields')
    seen.add(id)
    return { id, lng, lat, category, name, hours }
  })
}
let loaded: Promise<TradingPlace[]> | undefined
export function loadTradingPlaces(): Promise<TradingPlace[]> {
  return (loaded ??= fetch(tradingUrl, { signal: AbortSignal.timeout(12000) })
    .then(async (response) => {
      if (!response.ok) throw new Error('Trading hours unavailable')
      return decodeTradingPlaces(await response.json())
    })
    .catch((error) => {
      loaded = undefined
      throw error
    }))
}

// opening_hours reads local calendar fields. Supply the selected Sofia wall clock
// unchanged, including on devices outside Bulgaria. Never roll a missing hour forward.
const sofia = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Sofia',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
function sofiaClock(at: number) {
  const part = Object.fromEntries(sofia.formatToParts(at).map(({ type, value }) => [type, value]))
  return [part.year, part.month, part.day].join('-') + ' ' + part.hour + ':' + part.minute
}
let lastClock: { key: string; at?: Date } | undefined
function wallClock(date: string, time: string): Date | undefined {
  const key = date + ' ' + time
  if (lastClock?.key === key) return lastClock.at
  lastClock = { key }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return
  const local = date + 'T' + time + ':00'
  const nominal = Date.parse(local + 'Z')
  if (!Number.isFinite(nominal) || ![2, 3].some((offset) => sofiaClock(nominal - offset * 3600000) === key)) return
  const at = new Date(local)
  if (at.getHours() !== Number(time.slice(0, 2)) || at.getMinutes() !== Number(time.slice(3))) return
  lastClock.at = at
  return at
}
export const validTradingTime = (date: string, time: string) => Boolean(wallClock(date, time))
const parsed = new Map<string, OpeningHours | null>()
export function evaluateHours(place: TradingPlace, date: string, time: string): TradingState {
  const at = wallClock(date, time)
  const hours = place.hours.trim()
  if (!at || !hours || /sunrise|sunset|dawn|dusk/i.test(hours)) return 'unknown'
  if (!parsed.has(hours)) {
    try {
      parsed.set(hours, new OpeningHours(hours, { address: { country_code: 'bg' } }))
    } catch {
      parsed.set(hours, null)
    }
  }
  try {
    return parsed.get(hours)?.getStateString(at, true) ?? 'unknown'
  } catch {
    return 'unknown'
  }
}

const earth = 6371008.8
const rad = Math.PI / 180
export function tradingCoverage(point: Point | undefined, radius: TradingRadius) {
  if (!point) return 'unplaced'
  const dy = radius / earth
  const dx = Math.asin(Math.sin(dy) / Math.cos(point.lat * rad))
  return point.lat - dy / rad >= south &&
    point.lat + dy / rad <= north &&
    point.lng - dx / rad >= west &&
    point.lng + dx / rad <= east
    ? 'complete'
    : 'partial'
}
function metres(a: Point, b: Point) {
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
  return 2 * earth * Math.asin(Math.sqrt(h))
}

export type TradingHit = {
  place: TradingPlace
  distances: (number | null)[]
  count: number
  nearest: number
}
export function tradingProximity(points: (Point | undefined)[], places: TradingPlace[], radius: TradingRadius) {
  const coverage = points.map((p) => tradingCoverage(p, radius))
  const hits: TradingHit[] = []
  for (const place of places) {
    const distances = points.map((p, index) => {
      if (
        !p ||
        coverage[index] !== 'complete' ||
        Math.abs(p.lat - place.lat) > 0.01 ||
        Math.abs(p.lng - place.lng) > 0.01
      )
        return null
      const d = metres(p, place)
      return d <= radius ? d : null
    })
    const relevant = distances.filter((d): d is number => d !== null)
    if (relevant.length)
      hits.push({
        place,
        distances,
        count: relevant.length,
        nearest: Math.min(...relevant),
      })
  }
  hits.sort((a, b) => a.nearest - b.nearest || a.place.id - b.place.id)
  return { coverage, hits }
}

const bucket = () => ({ open: 0, closed: 0, unknown: 0, total: 0 })
export function tradingReport(near: ReturnType<typeof tradingProximity>, selection: TradingSelection) {
  const totals = near.coverage.map((coverage) =>
    coverage === 'complete'
      ? {
          direct: bucket(),
          substitute: bucket(),
          anchor: bucket(),
          all: bucket(),
          shared: 0,
        }
      : null,
  )
  const items = near.hits.map((hit) => {
    const role = tradingRole(hit.place, selection)
    const state = evaluateHours(hit.place, selection.date, selection.time)
    if (role !== 'ignore') {
      hit.distances.forEach((value, i) => {
        const site = totals[i]
        if (value === null || !site) return
        const groups = role === 'both' ? [site.direct, site.anchor] : [site[role]]
        for (const group of [...groups, site.all]) {
          group[state]++
          group.total++
        }
        if (hit.count > 1) site.shared++
      })
    }
    return { ...hit, role, state }
  })
  return { totals, items }
}

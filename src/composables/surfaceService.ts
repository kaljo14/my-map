export const TRANSIT_TYPES = ['bus', 'tram', 'trolleybus'] as const
export type Mode = (typeof TRANSIT_TYPES)[number]
export const colors: Record<Mode, string> = {
  bus: '#1758b6',
  tram: '#b84509',
  trolleybus: '#762e9e',
}

export function modeName(mode: Mode, language: string) {
  return language === 'bg'
    ? { bus: 'Автобус', tram: 'Трамвай', trolleybus: 'Тролейбус' }[mode]
    : { bus: 'Bus', tram: 'Tram', trolleybus: 'Trolleybus' }[mode]
}

export interface Platform {
  mode: Mode
  code: string
  name: string
  en?: string
  point: [number, number]
  transfers?: { to: string; seconds: number }[]
  // Distinct trips per route and service hour. Empty for terminal-only platforms.
  departures?: Record<string, number[]>
}

export interface Pattern {
  route: string
  number: string
  mode: Mode
  shape: string
  stops: string[]
  trips: number
}

export interface SurfaceDay {
  service_date: string
  retrieved_at: string
  sha256: string
  stops: Record<string, Platform>
  patterns: Pattern[]
  shapes: Record<string, [number, number][]>
  service_hours?: number
}

export function parseServiceHour(value: string) {
  return /^(?:[0-3]?[0-9]|4[0-7])$/.test(value) ? Number(value) : null
}

export function hourLabel(hour: number) {
  const start = hour % 24
  const clock = (n: number) => String(n).padStart(2, '0') + ':00'
  return clock(start) + '–' + clock(start + 1) + (hour >= 24 ? ' (+1)' : '')
}

// Each trip belongs to one route. A stop with no eligible departures has
// an empty object, while legacy snapshots omit hourly data entirely.
export function stopTrips(stop: Platform, hour: number, route = '') {
  if (!stop.departures) return undefined
  if (route) return stop.departures[route]?.[hour] ?? 0
  return Object.values(stop.departures).reduce((total, series) => total + (series[hour] ?? 0), 0)
}

function validSchedule(day: SurfaceDay) {
  const hours = day.service_hours
  if (hours === undefined) return true
  if (!Number.isInteger(hours) || hours < 24 || hours > 48) return false
  const routes = new Set(day.patterns.map((pattern) => pattern.route))
  return Object.values(day.stops).every(
    ({ departures }) =>
      departures &&
      typeof departures === 'object' &&
      !Array.isArray(departures) &&
      Object.entries(departures).every(
        ([route, series]) =>
          routes.has(route) &&
          Array.isArray(series) &&
          series.length === hours &&
          series.every((n) => Number.isSafeInteger(n) && n >= 0),
      ),
  )
}

export function nameOf(stop: Platform, language: string) {
  return language === 'en' && stop.en ? stop.en : stop.name
}

export function sofiaDate(now: Date) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Sofia' }).format(now)
}

export function validDay(day: SurfaceDay, includeHourly = true) {
  const validPoint = (c: [number, number]) => c?.length === 2 && c.every(Number.isFinite)
  const date = new Date(day.service_date)
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day.service_date) &&
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === day.service_date &&
    Number.isFinite(Date.parse(day.retrieved_at)) &&
    /^[a-f0-9]{64}$/.test(day.sha256) &&
    day.patterns.length > 0 &&
    day.patterns.every(
      (p) =>
        TRANSIT_TYPES.includes(p.mode) &&
        p.route &&
        p.number &&
        day.shapes[p.shape]?.length &&
        p.stops.length > 1 &&
        p.stops.every(
          (id) => day.stops[id]?.mode === p.mode && day.stops[id]?.name && validPoint(day.stops[id]!.point),
        ),
    ) &&
    Object.values(day.shapes).every((shape) => shape.length > 1 && shape.every(validPoint)) &&
    (!includeHourly || validSchedule(day)) &&
    Object.values(day.stops).every(
      (stop) =>
        !stop.transfers ||
        stop.transfers.every((t) => day.stops[t.to]?.name && Number.isInteger(t.seconds) && t.seconds >= 0),
    )
  )
}

export function routeList(patterns: Pattern[]) {
  const byID = new Map<string, Pattern>()
  for (const p of patterns) byID.set(p.route, p)
  return [...byID.values()].sort(
    (a, b) =>
      TRANSIT_TYPES.indexOf(a.mode) - TRANSIT_TYPES.indexOf(b.mode) ||
      a.number.localeCompare(b.number, 'bg', { numeric: true }),
  )
}

// Each pattern is one exact ordered stop sequence and shape. A shape may
// serve several routes. Never merge opposite platforms by name or stop code.
export function network(day: SurfaceDay, modes: string[], selectedRoute: string) {
  const available = day.patterns.filter((p) => modes.includes(p.mode))
  const visible = selectedRoute ? available.filter((p) => p.route === selectedRoute) : available
  const platforms = new Map<string, Pattern[]>()
  const shapes = new Map<string, Pattern[]>()
  for (const pattern of visible) {
    for (const id of new Set(pattern.stops)) {
      if (!platforms.has(id)) platforms.set(id, [])
      platforms.get(id)!.push(pattern)
    }
    if (!shapes.has(pattern.shape)) shapes.set(pattern.shape, [])
    shapes.get(pattern.shape)!.push(pattern)
  }
  return { platforms, shapes, routes: routeList(available), visible }
}

// Group repeated short turns by the actual destination at this platform.
// Clicking the route still reveals every served stop in order.
export function directions(patterns: Pattern[], platform?: string) {
  const byLine = new Map<string, Pattern>()
  for (const p of patterns) {
    const origin = platform ? '' : p.stops[0]
    const key = JSON.stringify([p.route, origin, p.stops.at(-1)])
    const prev = byLine.get(key)
    if (!prev || prev.stops.length < p.stops.length) byLine.set(key, p)
  }
  return [...byLine.values()].sort((a, b) => b.trips - a.trips)
}

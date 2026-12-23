import type { MarketPage } from './monitor'

export const activityKeys = ['new', 'withdrawn', 'cut', 'increase', 'relisted'] as const
export type Movement = (typeof activityKeys)[number]
export type AnalyticsRange = { start: string; end: string }
export type SnapshotDay = { day: string; active: number | null; median: number | null }

const dayMs = 86400000
export function validRange({ start, end }: AnalyticsRange) {
  const valid = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && shiftDay(d, 0) === d
  return valid(start) && valid(end) && start <= end && start >= '1900-01-01' && end < '9999-12-31'
}
export function shiftDay(day: string, count: number) {
  return new Date(Date.parse(day) + count * dayMs).toISOString().slice(0, 10)
}

export function previousRange({ start, end }: AnalyticsRange) {
  const length = Math.round((Date.parse(end) - Date.parse(start)) / dayMs) + 1
  return { start: shiftDay(start, -length), end: shiftDay(start, -1) }
}

export function sofiaMidnight(day: string) {
  const midnight = new Date(day + 'T00:00:00Z')
  if (!Number.isFinite(+midnight)) return
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Sofia', timeZoneName: 'longOffset' })
  const offset = formatter.formatToParts(midnight).find(p => p.type === 'timeZoneName')?.value.slice(3)
  return new Date(day + 'T00:00:00' + (offset || 'Z'))
}

export function analyticsRows(market: MarketPage, range?: AnalyticsRange, history: SnapshotDay[] = []) {
  const scans = new Map(market.scan_days?.map(s => [s.day, s]))
  const snapshots = new Map(history.map(s => [s.day, s]))
  const events = new Map<string, Partial<Record<Movement, number>>>()
  for (const { day, label, count } of market.daily ?? []) {
    const key = activityKeys.find(k => k === label)
    if (!key) continue
    const row = events.get(day) ?? {}
    row[key] = (row[key] ?? 0) + count
    events.set(day, row)
  }
  const dates = [...scans.keys(), ...snapshots.keys(), ...events.keys()].sort()
  const first = range?.start ?? dates[0]
  const last = range?.end ?? dates.at(-1)
  if (!first || !last || first > last) return []
  const rows = []
  // Avoid allocating millions of days for malformed or very long custom links.
  const length = (Date.parse(last) - Date.parse(first)) / dayMs + 1
  const days = length <= 3660
    ? Array.from({ length }, (_, i) => shiftDay(first, i))
    : [...new Set(dates)].filter(d => d >= first && d <= last)
  for (const day of days) {
    const scan = scans.get(day)
    const completed = scan?.completed ?? 0
    const snapshot = snapshots.get(day)
    const baselines = scan?.baselines ?? 0
    const value = (key: Movement) => events.get(day)?.[key] ?? (completed > baselines ? 0 : null)
    rows.push({
      day, completed, baselines, portals: scan?.portals ?? 0,
      active: snapshot?.active ?? null, median: snapshot?.median ?? null,
      new: value('new'), withdrawn: value('withdrawn'), cut: value('cut'),
      increase: value('increase'), relisted: value('relisted'),
    })
  }
  return rows
}

export type AnalyticsRow = ReturnType<typeof analyticsRows>[number]
export function observedTotal(rows: AnalyticsRow[], key: Movement) {
  return rows.reduce<number | null>((sum, r) => r[key] == null ? sum : (sum ?? 0) + r[key], null)
}

export function analyticsCsv(rows: AnalyticsRow[], sale: boolean, source?: string) {
  const columns = ['day', 'completed', 'portals', 'active', 'median', ...activityKeys] as const
  const header = ['Sofia date', 'Completed scans', 'Portals', source ? `Historical active (${source})` : 'Historical active',
    sale ? 'EUR/m²' : 'EUR/m²/month', ...activityKeys]
  return [header.join(','), ...rows.map(row => columns.map(key => row[key]).join(','))].join('\r\n')
}

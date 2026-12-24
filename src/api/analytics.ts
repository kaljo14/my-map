import type { HistoricalRate, MarketPage } from './monitor'

export const activityKeys = ['new', 'withdrawn', 'cut', 'increase', 'relisted'] as const
export type Movement = (typeof activityKeys)[number]
export type AnalyticsRange = { start: string; end: string }
export type SnapshotDay = Pick<HistoricalRate, 'day' | 'active' | 'median'> &
  Partial<Pick<HistoricalRate, 'gap' | 'n' | 'observed_at' | 'reused'>>
export type HistoryStatus = 'idle' | 'unsupported' | 'empty' | 'loading' | 'ready' | 'failed'
type SnapshotStatus = NonNullable<HistoricalRate['gap']> | 'observed' | 'unavailable' | 'failed' | 'loading'

export type AnalyticsActivity = Pick<MarketPage, 'daily' | 'scan_days' | 'previous_scan_days'>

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

// The overview includes the previous calendar window only when both bounds
// were supplied. Partial days (today or a rolling 24h) need their own query.
export function previousActivity(market: MarketPage, current: URLSearchParams, prior: URLSearchParams) {
  const { previous_daily: daily, previous_scan_days: scan_days } = market
  if (!daily || !scan_days || !market.daily || !market.scan_days || !current.has('through') ||
      prior.get('through') !== current.get('from')) return
  // Both periods share the API's row caps. A result at the cap may be truncated.
  if (market.daily.length + daily.length >= 6000 || market.scan_days.length + scan_days.length >= 3000) return
  return { daily, scan_days }
}

export function historyWindow(params: URLSearchParams, market: AnalyticsActivity, portals: number) {
  if (params.get('location') || params.has('polygon') || params.has('stars') || params.has('searches')) {
    return 'unsupported'
  }
  // Pooled rates require a completed scan on every selected portal on the same day.
  const days = market.scan_days
  if (!days || !portals || days.length + (market.previous_scan_days?.length ?? 0) >= 3000) return {}
  let firstDay: string | undefined
  let lastDay: string | undefined
  for (const { day, portals: scanned } of days) {
    if (!Number.isFinite(scanned)) return {}
    if (scanned < portals) continue
    if (!firstDay || day < firstDay) firstDay = day
    if (!lastDay || day > lastDay) lastDay = day
  }
  if (!firstDay || !lastDay) return 'empty'
  // Keep the original bounds for scope comparisons and the calendar. Only
  // skip pages that cannot add a usable observation to the padded rows.
  return { firstDay, beforeDay: shiftDay(lastDay, 1) }
}

// Include the UTC offset to disambiguate the repeated local hour when daylight saving ends.
const sofiaClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Sofia', timeZoneName: 'longOffset', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})
export function sofiaSnapshotTime(value?: string | null) {
  if (!value || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return null
  const at = Date.parse(value)
  if (!Number.isFinite(at)) return null
  const p = Object.fromEntries(sofiaClock.formatToParts(at).map(part => [part.type, part.value]))
  return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':' + p.second + p.timeZoneName.slice(3)
}

export function snapshotFields(row?: SnapshotDay, status: HistoryStatus = 'ready') {
  // Paginated history skips dates outside the window with complete portal coverage.
  // Empty responses, unsupported filters and HTTP failures have different meanings.
  let snapshot: SnapshotStatus
  if (status === 'unsupported' || status === 'failed' || status === 'loading') snapshot = status
  else if (status === 'idle') snapshot = 'unavailable'
  else if (row?.gap) snapshot = row.gap
  else if (!row) snapshot = 'missing'
  else snapshot = row.active == null ? 'unavailable' : 'observed'
  if (snapshot !== 'observed' || !row) {
    // Older APIs send n=0 for gaps, which is not an observed empty sample.
    return { snapshot, active: null, median: null, n: null, observed_at: null, reused: null }
  }
  return {
    snapshot, active: row.active, median: (row.n ?? 0) >= 10 ? row.median : null, n: row.n ?? null,
    observed_at: sofiaSnapshotTime(row.observed_at), reused: row.reused ?? null,
  }
}
export type SnapshotFields = ReturnType<typeof snapshotFields>

export function analyticsRows(market: AnalyticsActivity, range?: AnalyticsRange, history: SnapshotDay[] = [],
  status: HistoryStatus = 'ready', expectedPortals?: number) {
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
      ...snapshotFields(snapshot, status),
      activity: !completed ? 'missing' : completed === baselines ? 'baseline' :
        baselines || (expectedPortals && (scan?.portals ?? 0) < expectedPortals) ? 'partial' : 'observed',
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
  const columns = ['day', 'completed', 'portals', 'active', 'median', ...activityKeys,
    'snapshot', 'n', 'observed_at', 'reused', 'baselines', 'activity'] as const
  const header = ['Sofia date', 'Completed scans', 'Portals', source ? `Historical active (${source})` : 'Historical active',
    sale ? 'EUR/m²' : 'EUR/m²/month', ...activityKeys, 'Snapshot status', 'Priced sample',
    'Latest scan (Europe/Sofia)', 'Reused within active', 'Baseline scans', 'Activity coverage']
  return [header.join(','), ...rows.map(row => columns.map(key =>
    key === 'median' && (row.n ?? 0) < 10 ? null : row[key],
  ).join(','))].join('\r\n')
}

import type { SnapshotFields } from '@/api/analytics'
export const metrics = {
  median: { label: 'Median €/m²', color: '#ffc071' },
  active: { label: 'Active listings', color: '#94bdff' },
  new: { label: 'First seen', color: '#64dfbe' },
  withdrawn: { label: 'Withdrawn', color: '#ff938c' },
  cut: { label: 'Price cuts', color: '#ffca76' },
  increase: { label: 'Price rises', color: '#bba5ff' },
  relisted: { label: 'Relisted', color: '#76d1ff' },
}
export type Metric = keyof typeof metrics
export type TimelineRow = { day: string; completed: number; activity?: string } & SnapshotFields & Record<Metric, number | null>
export type Interval = 'Daily' | 'Weekly' | 'Monthly'

const dayMs = 86400000
const iso = (time: number) => new Date(time).toISOString().slice(0, 10)

function calendar(rows: TimelineRow[]) {
  const byDay = new Map(rows.map(row => [row.day, row]))
  const days = [...byDay.keys()].sort()
  const result: TimelineRow[] = []
  if (!days.length) return result
  const end = Date.parse(days[days.length - 1]!)
  const start = Date.parse(days[0]!)
  // Match analyticsRows' sparse fallback for very long custom links.
  if ((end - start) / dayMs >= 3660) return days.map(day => byDay.get(day)!)
  for (let time = start; time <= end; time += dayMs) {
    const day = iso(time)
    result.push(byDay.get(day) ?? {
      day, completed: 0, snapshot: 'missing', n: null, observed_at: null, reused: null,
      active: null, median: null, new: null, withdrawn: null, cut: null, increase: null, relisted: null,
    })
  }
  return result
}

export function timeline(rows: TimelineRow[], interval: Interval, previous: TimelineRow[] = []) {
  const prior = calendar(previous)
  const groups = new Map<string, { current: TimelineRow[]; previous: TimelineRow[] }>()
  calendar(rows).forEach((row, index) => {
    let key = interval === 'Monthly' ? row.day.slice(0, 7) : row.day
    if (interval === 'Weekly') {
      const date = new Date(row.day)
      key = iso(date.getTime() - ((date.getUTCDay() + 6) % 7) * dayMs)
    }
    const group = groups.get(key) ?? { current: [], previous: [] }
    group.current.push(row)
    // Keep comparison windows the same length even across different calendar boundaries.
    const match = prior[index]
    if (match) group.previous.push(match)
    groups.set(key, group)
  })
  return [...groups.values()]
}

// Stock points can come from different dates if the newest scan had no priced listings.
export function snapshotFor(rows: TimelineRow[], metric: Metric) {
  if (metric !== 'median' && metric !== 'active') return
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i]![metric] != null) return rows[i]
  }
  return rows.at(-1)
}

export function summarize(rows: TimelineRow[], metric: Metric, expected = rows.length) {
  const stock = metric === 'median' || metric === 'active'
  let partial = false
  let total = 0
  let count = 0
  let latest: number | null = null
  for (const row of rows) {
    const value = row[metric]
    if (value === null) continue
    if (!stock && row.activity === 'partial') partial = true
    latest = value
    total += value
    count++
  }
  return { value: stock ? latest : count ? total : null, partial: partial || count < expected }
}

export function linePath(points: { x: number; y: number | null; partial: boolean }[]) {
  let path = ''
  let connected = false
  for (const point of points) {
    if (point.y === null || point.partial) {
      connected = false
      continue
    }
    path += `${connected ? 'L' : 'M'}${point.x},${point.y}`
    connected = true
  }
  return path
}

// Draw a series' static markers as two SVG paths. Moving the cursor only
// updates the highlighted circle, even on a multi-year comparison.
export function markerPaths(points: { x: number; y: number | null; partial: boolean }[]) {
  let solid = ''
  let hollow = ''
  for (const { x, y, partial } of points) {
    if (y === null) continue
    if (partial) hollow += `M${x - 3},${y}a3,3 0 1,0 6,0a3,3 0 1,0 -6,0Z`
    else solid += `M${x - 2},${y}a2,2 0 1,0 4,0a2,2 0 1,0 -4,0Z`
  }
  return { solid, hollow }
}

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
export type TimelineRow = { day: string; completed: number } & Record<Metric, number | null>
export type Interval = 'Daily' | 'Weekly' | 'Monthly'

const dayMs = 86400000
const iso = (time: number) => new Date(time).toISOString().slice(0, 10)

function calendar(rows: TimelineRow[]) {
  const byDay = new Map(rows.map(row => [row.day, row]))
  const days = [...byDay.keys()].sort()
  const result: TimelineRow[] = []
  if (!days.length) return result
  const end = Date.parse(days[days.length - 1]!)
  for (let time = Date.parse(days[0]!); time <= end; time += dayMs) {
    const day = iso(time)
    result.push(byDay.get(day) ?? {
      day, completed: 0, active: null, median: null, new: null, withdrawn: null, cut: null, increase: null, relisted: null,
    })
  }
  return result
}

export function timeline(rows: TimelineRow[], interval: Interval, previous: TimelineRow[] = []) {
  const prior = calendar(previous)
  const groups = new Map<string, { current: TimelineRow[]; previous: TimelineRow[] }>()
  calendar(rows).forEach((row, index) => {
    const date = new Date(row.day)
    const monday = iso(date.getTime() - ((date.getUTCDay() + 6) % 7) * dayMs)
    const key = interval === 'Daily' ? row.day : interval === 'Weekly' ? monday : row.day.slice(0, 7)
    const group = groups.get(key) ?? { current: [], previous: [] }
    group.current.push(row)
    // Keep comparison windows the same length even across different calendar boundaries.
    const match = prior[index]
    if (match) group.previous.push(match)
    groups.set(key, group)
  })
  return [...groups.values()]
}

export function summarize(rows: TimelineRow[], metric: Metric, expected = rows.length) {
  let total = 0
  let count = 0
  let latest: number | null = null
  for (const row of rows) {
    const value = row[metric]
    if (value === null) continue
    latest = value
    total += value
    count++
  }
  const stock = metric === 'median' || metric === 'active'
  return { value: stock ? latest : count ? total : null, partial: count < expected }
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

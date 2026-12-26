import {
  previousRange,
  shiftDay,
  sofiaMidnight,
  type AnalyticsRange,
} from './analytics'
import { localDay } from './monitor'

const dayMs = 86_400_000

function midnight(day: string) {
  const date = sofiaMidnight(day)
  if (!date || !Number.isFinite(date.getTime()))
    throw new RangeError('Invalid Sofia date')
  return date
}

// Custom ranges are validated by the monitor before requesting data. The API
// uses an exclusive upper bound, so advance by a calendar day even across DST.
export function applyMarketPeriod(
  params: URLSearchParams,
  period: string,
  dates: AnalyticsRange,
  analytics: boolean,
  now: number,
) {
  if (period === 'all') return
  if (period === 'custom') {
    params.set('from', midnight(dates.start).toISOString())
    params.set('through', midnight(shiftDay(dates.end, 1)).toISOString())
  } else if (period === 'today' || (analytics && Number(period) > 1)) {
    const days = period === 'today' ? 1 : Number(period)
    params.set(
      'from',
      midnight(shiftDay(localDay(now), 1 - days)).toISOString(),
    )
  } else {
    // The 24-hour option always rolls, including on the analytics page.
    params.set('from', new Date(now - Number(period) * dayMs).toISOString())
  }
}

export function marketRange(
  params: URLSearchParams,
  now: number,
): AnalyticsRange | undefined {
  const from = params.get('from')
  if (!from) return
  const through = params.get('through')
  return {
    start: localDay(Date.parse(from)),
    end: localDay(through ? Date.parse(through) - 1 : now),
  }
}

export function comparisonParams(
  current: URLSearchParams,
  range: AnalyticsRange,
  period: string,
  now: number,
) {
  const params = new URLSearchParams(current)
  if (period === '1') {
    const from = current.get('from')
    if (!from) throw new RangeError('Missing start of rolling period')
    params.set('through', from)
    params.set('from', new Date(Date.parse(from) - dayMs).toISOString())
    return params
  }

  const prior = previousRange(range)
  const from = midnight(prior.start)
  const boundary = midnight(range.start).getTime()
  let through = boundary
  if (range.end === localDay(now)) {
    // Only compare the elapsed part of today, capped at the next midnight.
    const elapsed = now - midnight(range.end).getTime()
    through = Math.min(midnight(prior.end).getTime() + elapsed, boundary)
  }
  if (through <= from.getTime()) throw new RangeError('Empty comparison period')
  params.set('from', from.toISOString())
  params.set('through', new Date(through).toISOString())
  return params
}

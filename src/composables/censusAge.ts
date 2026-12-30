import type { ExpressionSpecification, FilterSpecification } from 'maplibre-gl'

// Each set of five lower bounds drives both the legend and the step expression.
export const censusMetrics = [
  {
    id: '',
    field: 'population',
    en: 'All residents',
    bg: 'Всички жители',
    stops: [0, 1000, 5000, 10000, 15000],
  },
  {
    id: 'youth',
    field: 'youth',
    en: 'Ages 0–14 · count',
    bg: '0–14 г. · брой',
    stops: [0, 100, 500, 1000, 2000],
  },
  {
    id: 'adult',
    field: 'adult',
    en: 'Ages 15–64 · count',
    bg: '15–64 г. · брой',
    stops: [0, 500, 3000, 6000, 10000],
  },
  {
    id: 'senior',
    field: 'senior',
    en: 'Ages 65+ · count',
    bg: '65+ г. · брой',
    stops: [0, 200, 750, 1500, 2500],
  },
  {
    id: 'youthPct',
    field: 'youth',
    en: 'Ages 0–14 · share',
    bg: '0–14 г. · дял',
    stops: [0, 10, 13, 16, 20],
  },
  {
    id: 'adultPct',
    field: 'adult',
    en: 'Ages 15–64 · share',
    bg: '15–64 г. · дял',
    stops: [0, 60, 64, 67, 70],
  },
  {
    id: 'seniorPct',
    field: 'senior',
    en: 'Ages 65+ · share',
    bg: '65+ г. · дял',
    stops: [0, 15, 18, 22, 25],
  },
] as const

export function censusMetric(id: string) {
  return censusMetrics.find((m) => m.id === id) ?? censusMetrics[0]
}

const colors = {
  population: ['#e7f1fb', '#a5d4eb', '#579acc', '#225da3', '#132968'],
  youth: ['#e5f5e0', '#a1d99b', '#41ab5d', '#238b45', '#005a32'],
  adult: ['#e0f3f8', '#abd9e9', '#4eb3d3', '#2b8cbe', '#08589e'],
  senior: ['#f2f0f7', '#cbc9e2', '#9e9ac8', '#756bb1', '#54278f'],
} as const

export function censusLegend(id: string) {
  const m = censusMetric(id)
  return m.stops.map((n, i) => ({
    color: colors[m.field][i]!,
    label: m.id.endsWith('Pct') ? '≥' + n + '%' : n + '+',
  }))
}

function measure(id: string): ExpressionSpecification {
  const m = censusMetric(id)
  const value: ExpressionSpecification = ['number', ['get', m.field], -1]
  if (!m.id.endsWith('Pct')) return value
  const total: ExpressionSpecification = ['number', ['get', 'population'], -1]
  // Suppressed counts, empty cells and inconsistent protected totals have no share.
  return [
    'case',
    ['all', ['>', total, 0], ['>=', value, 0], ['<=', value, total]],
    ['/', ['*', 100, value], total],
    -1,
  ]
}

export function censusFill(id: string): ExpressionSpecification {
  const m = censusMetric(id)
  const ramp = colors[m.field]
  return [
    'step',
    measure(id),
    ramp[0],
    m.stops[1],
    ramp[1],
    m.stops[2],
    ramp[2],
    m.stops[3],
    ramp[3],
    m.stops[4],
    ramp[4],
  ]
}

export function censusFilter(
  id: string,
  minimum: number,
): FilterSpecification | null {
  const threshold: ExpressionSpecification | null = minimum
    ? ['>=', ['get', 'population'], minimum]
    : null
  if (!censusMetric(id).id) return threshold
  const valid: ExpressionSpecification = ['>=', measure(id), 0]
  return threshold ? ['all', threshold, valid] : valid
}

export function censusReading(
  id: string,
  properties: Record<string, unknown>,
  locale: string,
) {
  const m = censusMetric(id)
  const value = properties[m.field]
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    return '—'
  if (!m.id.endsWith('Pct')) return value.toLocaleString(locale)
  const total = properties.population
  if (
    typeof total !== 'number' ||
    !Number.isFinite(total) ||
    total <= 0 ||
    value > total
  )
    return '—'
  return (value / total).toLocaleString(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
  })
}

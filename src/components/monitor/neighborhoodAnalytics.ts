import { districtMatches } from '../../api/districts.ts'
import type { MarketPage } from '../../api/monitor'

export type Neighborhood = NonNullable<MarketPage['districts']>[number]
export type SortColumn = 'name' | 'count' | 'median' | 'n' | 'unpinned' | 'total_median' | 'span' | 'cuts' | 'new_count' | 'withdrawn'
export type Metric = 'median' | 'count'
export const compareLimit = 5
export const minMapSample = 10
export const noDataColor = '#a4abb7'
export const mapColors = ['#a1e2d7', '#56b5aa', '#247f79', '#104e56'] as const

const collator = new Intl.Collator('bg', { numeric: true, sensitivity: 'base' })

export function neighborhoodRows(
  rows: Neighborhood[],
  search: string,
  column: SortColumn,
  ascending: boolean,
) {
  const query = search.trim()
  const filtered = rows.filter(row => !query ||
    row.name.toLowerCase().includes(query.toLowerCase()) || districtMatches(row.name, query))
  const direction = ascending ? 1 : -1
  return filtered.sort((a, b) => {
    const byName = collator.compare(a.name, b.name)
    if (column === 'name') return direction * byName
    const x = a[column], y = b[column]
    if (x == null) return y == null ? byName : 1
    if (y == null) return -1
    return direction * (x - y) || byName
  })
}

export function toggleNeighborhood(selected: readonly string[], name: string) {
  if (selected.includes(name)) return selected.filter(item => item !== name)
  return selected.length < compareLimit ? [...selected, name] : [...selected]
}

export function neighborhoodScale(
  boundaries: ReadonlyMap<string, string>,
  rows: ReadonlyMap<string, Neighborhood>,
  metric: Metric,
) {
  const values = [...new Set(boundaries.values())].flatMap(name => {
    const row = rows.get(name)
    const value = row?.[metric]
    return value == null || !Number.isFinite(value) ||
      (metric === 'median' && (!row || row.n < minMapSample)) ? [] : [[name, value] as const]
  })
  const min = values.length ? Math.min(...values.map(([, value]) => value)) : null
  const max = values.length ? Math.max(...values.map(([, value]) => value)) : null
  const colors = new Map<string, string>()
  if (min != null && max != null) {
    const byName = new Map(values.map(([name, value]) => {
      const index = min === max ? 1 :
        Math.min(mapColors.length - 1, Math.floor(mapColors.length * (value - min) / (max - min)))
      return [name, mapColors[index]!] as const
    }))
    for (const [label, name] of boundaries) {
      const color = byName.get(name)
      if (color) colors.set(label, color)
    }
  }
  return { min, max, colors }
}

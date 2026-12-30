import { corners, mesh } from '@/composables/gridMesh'
import { readGrid } from '@/composables/intelligenceGrid'
import { distance, type Location } from '@/composables/buildingPicker'
import { districtMatches } from '@/api/districts'
import { inSofia, siteMap } from '../monitor/shopSite'
import type { Seed } from './site'

export type Section = Location & {
  id: number
  name: string
  district: string
  // Shops, food, services, other destinations, transit and residents in 200 m.
  counts: number[]
  nearby: number
  indoor: number
}

export function parseSections(data: { version: number; names: string[]; rows: number[][] }): Section[] {
  if (data.version !== 1 || !Array.isArray(data.names) || data.rows?.length !== 7067)
    throw Error('Incomplete streets')
  return data.rows.map((row) => {
    const point = { lng: row[3]! / 1e6, lat: row[4]! / 1e6 }
    const name = data.names[row[1]!],
      district = data.names[row[2]!]
    if (
      row.length !== 13 ||
      !row.every((n) => Number.isSafeInteger(n) && n >= 0) ||
      typeof name !== 'string' ||
      !name.trim() ||
      typeof district !== 'string' ||
      !inSofia(point)
    )
      throw Error('Invalid street')
    return { ...point, id: row[0]!, name, district, counts: row.slice(5, 11), nearby: row[11]!, indoor: row[12]! }
  })
}

export async function expansionData(part: 'population' | 'streets', signal: AbortSignal) {
  const file = part === 'population' ? 'population.bin' : 'expansion.json'
  const response = await fetch('/intelligence/' + file, { signal })
  if (!response.ok) throw Error('Unavailable')
  return part === 'population'
    ? readGrid('Residents100m', await response.arrayBuffer())
    : parseSections(await response.json())
}

// Keep fractional coordinates on the app's 16×16 projection mesh. cellIndex
// rounds to a single pixel, moving a 500 m circle by as much as 71 metres.
const [west, north] = corners[0]!,
  [east, south] = corners[1]!
const mercator = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180))
const width = 520,
  height = 510
export function fractionalCell(point: Location) {
  const x = (16 * (point.lng - west!)) / (east! - west!)
  const y = (16 * (mercator(north!) - mercator(point.lat))) / (mercator(north!) - mercator(south!))
  if (!(x >= 0 && x < 16 && y >= 0 && y < 16)) return
  const i = Math.floor(x),
    j = Math.floor(y),
    p = j * 17 + i
  function coordinate(axis: number) {
    const at = (k: number) => mesh[k]![axis]! * (1 - (x - i)) + mesh[k + 1]![axis]! * (x - i)
    return at(p) * (1 - (y - j)) + at(p + 17) * (y - j)
  }
  return { col: coordinate(0), row: coordinate(1) }
}

export type Radius = 250 | 500 | 750
export type Reach = { total: number; shared: number; added: number; overlap: number | null }
export function network(grid: Uint16Array, radius: Radius, branches: Location[]) {
  // One stable ID per resident cell. Multiple branches and co-located pins
  // cover it only once. Never silently fill missing cells with zero.
  function cells(point: Location) {
    const center = fractionalCell(point)
    if (!center) return
    const { col, row } = center,
      r = radius / 100
    const indices = []
    for (let y = Math.ceil(row - r - 0.5); y <= row + r - 0.5; y++) {
      for (let x = Math.ceil(col - r - 0.5); x <= col + r - 0.5; x++) {
        if ((x + 0.5 - col) ** 2 + (y + 0.5 - row) ** 2 > r * r) continue
        const k = y * width + x
        if (x < 0 || x >= width || y < 0 || y >= height || grid[k] === undefined || grid[k] === 65535) return
        indices.push(k)
      }
    }
    return indices
  }
  function union(points: Location[]) {
    const all = new Set<number>()
    for (const point of points) {
      const area = cells(point)
      if (!area) return
      for (const id of area) all.add(id)
    }
    return all
  }
  const covered = union(branches)
  if (!covered) return
  const population = [...covered].reduce((n, k) => n + grid[k]!, 0)
  function reach(points: Location[]): Reach | undefined {
    const ids = points.length === 1 ? cells(points[0]!) : union(points)
    if (!ids) return
    let total = 0,
      shared = 0
    for (const id of ids) {
      total += grid[id]!
      if (covered!.has(id)) shared += grid[id]!
    }
    return { total, shared, added: total - shared, overlap: total ? (100 * shared) / total : null }
  }
  return { population, reach }
}

export function nearestSection(sections: Section[], point: Location) {
  let nearest: Section | undefined
  let metres = 200
  for (const section of sections) {
    const gap = distance(section, point)
    if (gap <= metres) {
      nearest = section
      metres = gap
    }
  }
  if (nearest) return { section: nearest, metres: Math.round(metres) }
}

// Compare feature counts, never sales or a site's overall quality. A single
// POI discrepancy gets a smaller penalty than an entire missing cluster.
export function difference(a: Section, b: Section, focus: number) {
  let sum = 0,
    weights = 0
  for (const [k, v] of a.counts.entries()) {
    const other = b.counts[k]!
    const weight = k === focus ? 2 : 1
    const floor = k === 5 ? 200 : 3
    sum += (weight * Math.abs(v - other)) / Math.max(floor, v, other)
    weights += weight
  }
  return sum / weights
}

export function scoutSections(
  sections: Section[],
  reference: Section,
  coverage: NonNullable<ReturnType<typeof network>>,
  options: { focus: number; maxOverlap: number; byReach: boolean; query: string },
) {
  const candidates = []
  const q = options.query.trim()
  for (const street of sections) {
    if (distance(street, reference) < 500) continue
    const gap = difference(street, reference, options.focus)
    if (gap > 0.5) continue
    if (q && !districtMatches(street.name, q) && !districtMatches(street.district, q)) continue
    const area = coverage.reach([street])
    if (!area || !area.added || area.overlap! > options.maxOverlap) continue
    candidates.push({ street, gap, area })
  }
  // Suppress repeated sections on the same road or adjacent block. Rank
  // incremental reach only among the closest comparables.
  candidates.sort((a, b) => a.gap - b.gap || b.area.added - a.area.added || a.street.id - b.street.id)
  const distinct: typeof candidates = []
  for (const entry of candidates) {
    if (distinct.some(({ street }) => street.name === entry.street.name || distance(street, entry.street) < 350))
      continue
    distinct.push(entry)
    if (distinct.length === 30) break
  }
  if (options.byReach) distinct.sort((a, b) => b.area.added - a.area.added)
  return distinct
}

export function scoutSeed(section: Section): Seed {
  const { name, district, lng, lat } = section
  return {
    name: [name, district].filter(Boolean).join(' · ').slice(0, 120),
    district,
    address: name,
    point: { lat, lng },
  }
}
export function expansionMap(point: Location) {
  const link = siteMap([point])
  if (!link) return
  const query = new URLSearchParams({ ...link.query, panel: 'layers', layers: 'Residents100m,Destinations' })
  return link.path + '?' + query
}

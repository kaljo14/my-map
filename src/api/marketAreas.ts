import { mapOffer, type AddressOffer } from './adresLocations'
import { reviewedOutlines } from './areaGroups'
import { districtKey } from './districts'

function uniqueLabels(names: string[]) {
  const labels = new Map<string, string | null>()
  for (const name of names) {
    const id = districtKey(name)
    if (!id || ['sofia', 'sofiya', 'izgrev', 'botunets', 'gorublyane'].includes(id)) continue
    labels.set(id, labels.has(id) ? null : name)
  }
  for (const [id, group] of reviewedOutlines(names)) labels.set(id, group.join(' / '))
  return labels
}

// Work from server totals, independent of which inventory page is loaded.
export function neighborhoodCoverage(
  districts: { name: string; unpinned?: number }[],
  names: string[],
) {
  const labels = uniqueLabels(names)
  const areas = districts.flatMap(({ name, unpinned }) =>
    unpinned && labels.get(districtKey(name)) ? [{ name, count: unpinned }] : [],
  ).sort((a, b) => b.count - a.count)
  return { areas, total: areas.reduce((sum, area) => sum + area.count, 0) }
}

export function marketAreas(offers: AddressOffer[], names: string[]) {
  const labels = uniqueLabels(names)
  const groups = new Map<string, AddressOffer[]>()
  for (const offer of offers) {
    if (!offer.neighborhood || mapOffer(offer)) continue
    const name = labels.get(districtKey(offer.neighborhood))
    if (!name) continue
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(offer)
  }
  return groups
}

export function isMarketTile(url: string, origin: string) {
  const target = new URL(url, origin)
  return target.origin === origin && target.pathname.startsWith('/api/martin/sofiaplan_neighborhoods_tiles/')
}

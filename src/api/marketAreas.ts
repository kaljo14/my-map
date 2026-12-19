import { mapOffer, type AddressOffer } from './adresLocations'
import { districtKey } from './districts'

export function marketAreas(offers: AddressOffer[], names: string[]) {
  const labels = new Map<string, string | null>()
  for (const name of names) {
    const id = districtKey(name)
    if (!id || ['sofia', 'sofiya', 'izgrev', 'botunets', 'gorublyane'].includes(id)) continue
    labels.set(id, labels.has(id) ? null : name)
  }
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

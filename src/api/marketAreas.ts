import { mapOffer, type AddressOffer } from './adresLocations'

// Match whole district names only. Keep numbered subdivisions and village / villa-zone prefixes.
const aliases: Record<string, string> = {
  center: 'tsentar',
  centre: 'tsentar',
  krustovavada: 'krastovavada',
  studentskicity: 'studentskigrad',
  krasnovillage: 'krasnoselo',
  buxton: 'bakston',
  durvenitsa: 'darvenitsa',
  hadjidimitar: 'hadzhidimitar',
}
const latin = Object.fromEntries(
  [...'абвгдежзийклмнопрстуфхцчшщъьюя'].map((letter, i) => [
    letter,
    'a b v g d e zh z i y k l m n o p r s t u f h ts ch sh sht a y yu ya'.split(' ')[i],
  ]),
)
function districtKey(name: string) {
  const value = name
    .trim()
    .toLowerCase()
    .replace(/^(ж\.?\s*к|кв)(?:\.\s*|\s+)/u, '')
    .replace(/[а-я]/gu, (c) => latin[c] ?? c)
    .replace(/(\d)[.\s-]+(?=\d)/gu, '$1_')
    .replace(/[.\s-]/gu, '')
    .replace(/^zoneb(?=\d)/, 'zonab')
  return Object.prototype.hasOwnProperty.call(aliases, value) ? aliases[value]! : value
}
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

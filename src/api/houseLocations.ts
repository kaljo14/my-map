import { mapOffer, type AddressOffer } from './adresLocations'
import type { Vertex } from './districts'
import settlements from './sofiaSettlements.json' with { type: 'json' }

export type HouseLocation = { kind: 'area' | 'pin'; center: Vertex; name: string }
type Place = { center: Vertex; name: string }
const places = new Map<string, Place>()

function normalize(raw: string) {
  return raw.toLowerCase().trim().replace(/\s+/gu, ' ')
    .replace(/^(?:село |village (?:of )?|с\.\s*)/u, 'с. ')
    .replace(/^(?:град |city |town |гр\.\s*)/u, 'гр. ')
    .replace(/^(.+) village$/u, 'с. $1').replace(/^(.+), city$/u, 'гр. $1')
}

// Official NSI WGS84 settlement points, exported by local/export_settlements.py.
// Preserve the distinctions between a town, a village and a railway settlement.
for (const [bg, en, kind, lng, lat] of settlements as [string, string, string, number, number][]) {
  const name = bg === 'Костенец' ? kind + ' ' + bg : bg
  const place: Place = { name, center: [lng, lat] }
  for (const label of [bg, en]) {
    places.set(normalize(kind + ' ' + label), place)
    if (bg !== 'Костенец') places.set(normalize(label), place)
  }
}
function aliases(base: string, ...names: string[]) {
  const place = places.get(normalize(base))!
  for (const name of names) places.set(normalize(name), place)
}
aliases('Гара Елин Пелин', 'с. Елин Пелин', 'village Elin Pelin')
aliases('Клисура', 'с. Клисура (Самоков)', 'Клисура (Самоков)')
aliases('Горна Василица', 'Gorna Vasilica')
aliases('Бухово', 'Bukhovo')

// Locality references outside the NSI populated places layer. Sources in docs/retail-monitoring.md.
function locality(name: string, center: Vertex, ...labels: string[]) {
  const place = { name, center }
  for (const label of [name, ...labels]) places.set(normalize(label), place)
}
locality('в.з. Ярема', [23.33316, 42.49982], 'в.з.Ярема', 'Ярема', 'v.z. Yarema', 'Yarema')
locality('к.к. Боровец', [23.60746, 42.26385], 'к.к.Боровец', 'Боровец', 'Borovets')
locality('м-т Мечката', [23.53674, 42.4243], 'Мечката', 'в.з. Мечката')

export function settlementPoint(name?: string | null) {
  return name ? places.get(normalize(name)) : undefined
}

// Prefer explicit locations and ignore distances and competing place names.
function placeInText(text?: string | null) {
  if (!text) return
  const exact = settlementPoint(text)
  if (exact) return exact
  const found = new Set<Place>()
  const prefixes = /(?<![\p{L}\d])(?:с\.|гр\.|в\.з\.|к\.к\.|м-т |село |град |village (?:of )?|city |town |в(?:ъв)? |in )\s*/giu
  for (const match of text.matchAll(prefixes)) {
    const before = text.slice(Math.max(0, match.index - 64), match.index)
    if (/(?:^|\s)(?:от|до|край|near|from)\s+$/iu.test(before)) continue
    if (/(?:офис(?:ът|а)?(?: на агенцията)?|office)\s+(?:(?:в(?:ъв)?|in)\s+)?$/iu.test(before)) continue
    const rest = text.slice(match.index + match[0].length)
    const words = rest.match(/^[\p{L}-]+(?:\s+[\p{L}-]+){0,3}/u)?.[0]?.split(/\s+/u) ?? []
    const prefix = match[0].replace(/^(?:в(?:ъв)?|in)\s+$/iu, '')
    while (words.length) {
      const place = settlementPoint(prefix + words.join(' '))
      if (place) { found.add(place); break }
      words.pop()
    }
  }
  return found.size === 1 ? [...found][0] : undefined
}

export function houseLocation(offer: AddressOffer): HouseLocation | undefined {
  const area = placeInText(offer.neighborhood) ?? placeInText(offer.address_text) ?? placeInText(offer.description)
  const pin = mapOffer(offer)
  if (pin && pin.lng >= 22.4 && pin.lng <= 24.5 && pin.lat >= 42 && pin.lat <= 43.3) {
    // A portal occasionally returns central Sofia for a village many kilometres away.
    const km = area ? Math.hypot((pin.lng - area.center[0]) * 82, (pin.lat - area.center[1]) * 111) : 0
    if (km <= 8) return { kind: 'pin', center: [pin.lng, pin.lat], name: area?.name ?? offer.neighborhood ?? '' }
  }
  if (area) return { ...area, kind: 'area' }
}

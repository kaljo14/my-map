// Match whole district names only. Keep numbered subdivisions and village / villa-zone prefixes.
const aliases: Record<string, string> = {
  belibrezi: 'belitebrezi',
  vrubnitsa: 'vrabnitsa',
  industrialzoneslatina: 'spzslatina',
  detskigradarea: 'mtdetskigrad',
  gardovaglava: 'mtgardovaglava',
  bunkera: 'vzbunkera',
  bankya: 'grbankya',
  krivinavillage: 'skrivina',
  suhareka: 'suhatareka',
  levtolstoy: 'tolstoy',
  manastirskilivadieast: 'manastirskilivadiiztok',
  manastirskilivadiwest: 'manastirskilivadizapad',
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
    'a b v g d e zh z i y k l m n o p r s t u f h ts ch sh sht a y yu ya'.split(
      ' ',
    )[i],
  ]),
)
export function districtKey(name: string) {
  const value = name
    .trim()
    .toLowerCase()
    .replace(/^(ж\.?\s*к|кв)(?:\.\s*|\s+)/u, '')
    .replace(/[а-я]/gu, (c) => latin[c] ?? c)
    .replace(/(\d)[.\s-]+(?=\d)/gu, '$1_')
    .replace(/[.\s-]/gu, '')
    .replace(/^village(?=[a-z])/, 's')
    .replace(/^city(?=[a-z])/, 'gr')
    .replace(/^zoneb(?=\d)/, 'zonab')
  return Object.prototype.hasOwnProperty.call(aliases, value)
    ? aliases[value]!
    : value
}

export type Vertex = [number, number]
export function inside([x, y]: Vertex, polygon: Vertex[]) {
  let contained = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i]!,
      [bx, by] = polygon[j]!
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
      contained = !contained
  }
  return contained
}

// Keep the API label as the value, including when a legacy page contains both spellings.
export function districtOptions(names: string[]) {
  const options = new Map<string, string>()
  for (const name of names) {
    const id = districtKey(name)
    if (id && (!options.has(id) || /[а-я]/iu.test(name))) options.set(id, name)
  }
  return [...options.values()].sort((a, b) =>
    a.localeCompare(b, 'bg', { numeric: true }),
  )
}

export function districtMatches(name: string, search: string) {
  if (!name || !search) return false
  const query = districtKey(search)
  const id = districtKey(name)
  return (
    !!query &&
    (id.includes(query) ||
      Object.entries(aliases).some(
        ([alias, target]) => target === id && alias.includes(query),
      ))
  )
}

import type { Place } from '@/api/places'
import { lang, regionalLocale, tr } from '@/language'

export const wording = (en: string, bg: string) => lang.value === 'bg' ? bg : en

export function observationDate(value?: string | null) {
  const time = Date.parse(value ?? '')
  if (!Number.isFinite(time)) return tr('Date unknown')
  return new Intl.DateTimeFormat(regionalLocale.value, {
    timeZone: 'Europe/Sofia', dateStyle: 'medium',
  }).format(time)
}

export function needsReview(value: string | null | undefined, days: number, now = Date.now()) {
  const time = Date.parse(value ?? '')
  return !Number.isFinite(time) || time > now || now - time >= days * 86_400_000
}

export function webLink(value?: string) {
  if (!value) return
  try {
    const link = new URL(value)
    if (['https:', 'http:'].includes(link.protocol) && !link.username && !link.password) return link.href
  } catch { /* Missing or malformed source URL. */ }
}

export function hasCoordinates(p: Pick<Place, 'lat' | 'lng'>) {
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 &&
    p.lat !== 0 && p.lng !== 0
}

export const groceryChains = {
  lidl: 'Lidl', kaufland: 'Kaufland', billa: 'Billa', fantastiko: 'Fantastico', minimart: 'Minimart',
}

export function parseGroceryTags(value: string) {
  const tags = value.toLowerCase().split(',').map(t => t.trim() === 'fantastico' ? 'fantastiko' : t.trim())
  if (tags.includes('big-chains')) return ['big-chains']
  return Object.keys(groceryChains).filter(chain => tags.includes(chain))
}

const aliases = new Map([
  ['фантастико', 'fantastiko'], ['fantastico', 'fantastiko'], ['лидл', 'lidl'],
  ['билла', 'billa'], ['била', 'billa'], ['кауфланд', 'kaufland'], ['минимарт', 'minimart'],
])

// Many branches have only a brand name. Match the brand at the start of the
// name with a word boundary. Generic tags and arbitrary substrings cannot qualify.
export function chainFor(name: string, tags: string[] = []) {
  const marked = parseGroceryTags(tags.filter(tag => tag !== 'big-chains').join(','))[0]
  if (marked && marked !== 'big-chains') return marked
  const brand = name.trim().toLowerCase().split(/[^\p{L}\p{N}]+/u)[0]!
  return aliases.get(brand) ?? (Object.hasOwn(groceryChains, brand) ? brand : undefined)
}

export function sourceTypes(value: unknown): string[] {
  let parsed = value
  if (typeof value === 'string') {
    if (value.trimStart().startsWith('[')) {
      try { parsed = JSON.parse(value) } catch { return [] }
    } else parsed = value.split(',')
  }
  return Array.isArray(parsed) ? parsed.filter(s => typeof s === 'string').map(s => s.trim()).filter(Boolean) : []
}

export function sportGroup(p: Pick<Place, 'types'>) {
  return sourceTypes(p.types).includes('gym') ? 'fitness' : 'other'
}

export function matchesBusiness(p: Place, category: string, selected: string[]) {
  if (p.business_status !== 'OPERATIONAL' || !hasCoordinates(p)) return false
  if (!selected.length) return true
  if (category === 'gym') return selected.includes(sportGroup(p))
  if (category !== 'grocery store') return true
  const chain = chainFor(p.name ?? '', p.tags)
  return !!chain && (selected.includes('big-chains') || selected.includes(chain))
}

export function businessLabel(category: string) {
  switch (category) {
    case 'gym': return wording('Gyms & sports', 'Фитнес и спорт')
    case 'grocery store': return tr('Grocery stores')
    case 'barbershop': return tr('Barbershops')
    case 'carwash': return tr('Car washes')
    default: return category
  }
}

export function combinedRating(stats: { ratedCount: number; avgRating: number }[]) {
  const total = stats.reduce((sum, s) => sum + s.ratedCount, 0)
  return total ? stats.reduce((sum, s) => sum + s.avgRating * s.ratedCount, 0) / total : 0
}

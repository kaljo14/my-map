import { category, type AddressOffer } from '@/api/adresLocations'
import type { Event, MarketPage } from '@/api/monitor'
import { lang } from '@/language'
import { commercialLabels as labels } from '@/api/commercialLabels'

const allKinds = [...labels.keys()]
export const commercialTypesParam = JSON.stringify(allKinds)
const commonKinds = ['Shop', 'Office', 'Заведение', 'Склад']

// The server ORs these read-only search rules before counting, clustering
// and paging. The dropdown's available facets never broaden this scope.
export const commercialSearches = JSON.stringify(
  allKinds.map((type) => ({ type })),
)

export function commercialKind(input: string): string {
  if (typeof input !== 'string') return ''
  const kind = category({ property_type: input.trim() })
  return labels.has(kind) ? kind : ''
}

export function isCommercialOffer(
  offer: Pick<AddressOffer, 'property_type'>,
  kind = '',
) {
  const actual = commercialKind(offer.property_type ?? '')
  return !!actual && (!kind || actual === commercialKind(kind))
}

// Activity is joined to today's card by portal ID. Older observations can
// describe a previous use of that ID, including a different property type.
export function isCommercialEvent(event: Event) {
  return [event.before, event.after].every(
    (row) =>
      row?.property_type == null ||
      (typeof row.property_type === 'string' &&
        !!commercialKind(row.property_type)),
  )
}

// The benchmark and its peers come from the subject ID independently of
// inventory filters. Reject the entire benchmark if any contributor is wrong.
export function isCommercialComparison(
  subject: AddressOffer,
  page: Pick<MarketPage, 'offers' | 'comparison'>,
) {
  const kind = commercialKind(subject.property_type ?? '')
  if (!kind) return false
  if (!page.comparison) return !page.offers.length
  return (
    commercialKind(page.comparison.category) === kind &&
    page.offers.every((peer) => isCommercialOffer(peer, kind))
  )
}

export function commercialLabel(kind: string): string {
  const pair = labels.get(commercialKind(kind)) ?? [
    'All commercial properties',
    'Всички бизнес имоти',
  ]
  return pair[lang.value === 'bg' ? 1 : 0]
}

export function commercialKinds(
  facets: string[] | undefined,
  selected: string,
) {
  const available = new Set(facets?.map(commercialKind).filter(Boolean))
  if (!available.size) for (const kind of commonKinds) available.add(kind)
  // A shared link can explicitly request a category that currently has no offers.
  available.add(commercialKind(selected))
  return allKinds.filter((kind) => available.has(kind))
}
